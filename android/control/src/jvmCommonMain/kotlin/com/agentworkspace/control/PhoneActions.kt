package com.agentworkspace.control

import com.agentworkspace.schema.GateAnsweredV1
import com.agentworkspace.schema.InboxAskV1
import com.agentworkspace.schema.InboxCardProjectV1
import com.agentworkspace.schema.InboxCardSetV1
import com.agentworkspace.schema.InboxCardValidV1
import com.agentworkspace.schema.InboxReplyRequestedV1
import com.agentworkspace.schema.InboxRunRequestedV1
import com.agentworkspace.schema.InboxSessionRequestedV1
import com.agentworkspace.schema.InboxTaskCreatedV1
import com.agentworkspace.schema.MessageSentV1
import com.agentworkspace.schema.SchemaViolation
import com.agentworkspace.schema.SessionResumeRequestedV1
import com.agentworkspace.schema.SessionStopRequestedV1
import com.agentworkspace.schema.TaskArchivedV1
import com.agentworkspace.schema.TaskAssignedV1
import com.agentworkspace.schema.TaskCreatedV1
import com.agentworkspace.schema.TaskRekeyedV1
import com.agentworkspace.schema.TaskUnarchivedV1
import com.agentworkspace.shared.merge.nextFreeKey
import com.agentworkspace.shared.merge.rekeyPlan
import com.agentworkspace.shared.model.TimeSource
import com.agentworkspace.shared.write.EventWriter
import com.agentworkspace.shared.write.Uuid7
import com.agentworkspace.shared.write.WriteRefusedException
import kotlinx.coroutines.CoroutineDispatcher
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext

/** The result of a phone action. */
sealed interface ActionResult {
    /** The event is in the log at [path]; [task] is the task of the event. */
    data class Done(
        val task: String,
        val path: String,
    ) : ActionResult

    /** Nothing was written; [message] tells the person why. */
    data class Refused(
        val message: String,
    ) : ActionResult
}

/** The form of a new task (docs/workflow.md 4.1): the first message and the optional fields. */
data class NewTaskDraft(
    val project: String,
    val firstMessage: String,
    val assignee: String? = null,
    val testServer: String? = null,
    val credentials: List<String> = emptyList(),
    val parent: String? = null,
    /** The session options of "Start a session now": the event has them only with an [assignee]. */
    val sessionOptions: SessionOptionsDraft? = null,
    /** "Runs in" of "Start a session now" (`tmux`, `orca`): the event has it only with an [assignee]. */
    val sessionHost: String? = null,
    /** The title; blank: the first line of the first message, as on the desktop. */
    val title: String? = null,
    /** The links of the task, for example `inbox:<card>` (openspec inbox-mattermost). */
    val links: List<String> = emptyList(),
) {
    companion object {
        /**
         * "Create task" of New task is enabled with a project, a first message that is not blank,
         * and no create in progress (openspec permissions-default: the pinned action bar).
         */
        fun canCreate(
            project: String?,
            firstMessage: String,
            creating: Boolean,
        ): Boolean = !creating && !project.isNullOrEmpty() && firstMessage.isNotBlank()
    }
}

/** The choices of "Start session": the assignee `agent@device`, "Runs in" and the session options. */
data class SessionStart(
    val assignee: String,
    val sessionHost: String?,
    val options: SessionOptionsDraft,
)

/**
 * The human actions of the phone (docs/workflow.md 6). Each one writes one event to the phone's own
 * log with the event writer of `shared`, then calls [afterWrite] with the path: the app starts a
 * targeted scan of the engine and an index refresh, so the change reaches the other devices in about
 * 1.3 s and the card shows "Answer sent" at once. One action at a time: the clock of the writer is
 * not shared between threads.
 */
@Suppress("TooManyFunctions", "LongParameterList") // One action per button. The tests set newId, io, images.
class PhoneActions(
    private val writer: EventWriter,
    private val snapshot: () -> WorkspaceSnapshot,
    private val afterWrite: suspend (String) -> Unit,
    private val time: TimeSource,
    private val io: CoroutineDispatcher = Dispatchers.IO,
    private val newId: (Long) -> String = { Uuid7.next(it) },
    /** The image writes of the phone (openspec image-attachments); null: a message has no images. */
    private val images: AttachmentWriter? = null,
) {
    private val lock = Mutex()

    /** The `(task, old key)` pairs that this process rekeyed. Changed only in [lock]. */
    private val rekeyed = mutableSetOf<Pair<String, String>>()

    /**
     * The numbers of the keys that this process wrote (a created key or a new key of a rekey). The index
     * can show them later than the next action: a double tap or the rekey collector must not use them
     * again. Changed only in [lock].
     */
    private val issued = mutableSetOf<Long>()

    /** Answers a gate: `gate.answered` with the gate id and the version that the card shows. */
    suspend fun answerGate(
        task: String,
        gate: String,
        answer: String,
        comment: String? = null,
    ): ActionResult {
        val view = snapshot().task(task) ?: return ActionResult.Refused("The task is not on this phone.")
        val open =
            view.gates.firstOrNull { it.gate == gate } ?: return ActionResult.Refused("The gate is not on this phone.")
        GateRules.problem(open, answer, comment)?.let { return ActionResult.Refused(it) }
        val data = GateAnsweredV1(gate, open.version, answer.trim(), comment?.trim()?.takeIf { it.isNotEmpty() })
        return write(task) { path -> writer.write(path, "gate.answered", GateAnsweredV1.serializer(), data) }
    }

    // ---- The Inbox (openspec inbox-mattermost): person events in the workspace log ----

    /**
     * Marks a card read or unread, done or not done, or changes its category: `inbox.card_set`.
     * It never writes a project: the project is its own event (`setCardProject`), so a read on the
     * phone never changes a project that another device set.
     */
    suspend fun setCard(
        card: String,
        read: Boolean? = null,
        done: Boolean? = null,
        category: String? = null,
    ): ActionResult {
        if (snapshot().cards.none { it.card == card }) return ActionResult.Refused(NO_CARD)
        val data = InboxCardSetV1(card, read, done, category)
        return writeWorkspace { path -> writer.write(path, "inbox.card_set", InboxCardSetV1.serializer(), data) }
    }

    /**
     * Marks many cards read or unread (openspec inbox-mark-read): one `inbox.card_set` for each card
     * whose state is different, then one refresh. [onChanged] gets the ids of these cards.
     */
    suspend fun setCardsRead(
        cards: List<String>,
        read: Boolean,
        onChanged: (List<String>) -> Unit = {},
    ): ActionResult {
        val known = snapshot().cards.associateBy { it.card }
        if (cards.any { it !in known }) return ActionResult.Refused(NO_CARD)
        val changed = cards.distinct().filter { known.getValue(it).read != read }
        if (changed.isEmpty()) return ActionResult.Refused(if (read) ALL_READ else ALL_UNREAD)
        val result =
            writeWorkspace { path ->
                for (card in changed) {
                    writer.write(path, "inbox.card_set", InboxCardSetV1.serializer(), InboxCardSetV1(card, read))
                }
            }
        if (result is ActionResult.Done) onChanged(changed)
        return result
    }

    /** Changes the project of a card (null: no project): `inbox.card_project`. */
    suspend fun setCardProject(
        card: String,
        project: String?,
    ): ActionResult {
        if (snapshot().cards.none { it.card == card }) return ActionResult.Refused(NO_CARD)
        if (project != null && snapshot().projects.none { it.slug == project }) {
            return ActionResult.Refused("No project $project on this phone.")
        }
        val data = InboxCardProjectV1(card, project)
        return writeWorkspace { path ->
            writer.write(path, "inbox.card_project", InboxCardProjectV1.serializer(), data)
        }
    }

    /** "Mark valid" of a card that an agent marked invalid (openspec inbox-topic-agent): `inbox.card_valid`. */
    suspend fun setCardValid(card: String): ActionResult {
        if (snapshot().cards.none { it.card == card }) return ActionResult.Refused(NO_CARD)
        val data = InboxCardValidV1(card)
        return writeWorkspace { path -> writer.write(path, "inbox.card_valid", InboxCardValidV1.serializer(), data) }
    }

    /** Asks the triage agent about a card: `inbox.ask`, with the images in `tasks/inbox/artifacts/<phone>/`. */
    suspend fun askCard(
        card: String,
        text: String,
        images: List<ImageInput> = emptyList(),
    ): ActionResult {
        if (snapshot().cards.none { it.card == card }) return ActionResult.Refused(NO_CARD)
        if (text.isBlank()) return ActionResult.Refused("Write a question.")
        images.problemFor(this.images)?.let { return ActionResult.Refused(it) }
        val ask = newId(time.now())
        return withImages(AttachmentWriter.INBOX, images) { list ->
            val records = list.map { InboxAskV1.AttachmentsItem(it.path, it.size, it.sha256, it.type) }
            val data = InboxAskV1(card, ask, text.trim(), records.ifEmpty { null })
            locked(WORKSPACE) { path -> writer.write(path, "inbox.ask", InboxAskV1.serializer(), data) }
        }
    }

    /** Sends a reply to the thread of a card: the collecting computer posts it once. */
    suspend fun replyCard(
        card: String,
        text: String,
    ): ActionResult {
        val view = snapshot().cards.firstOrNull { it.card == card } ?: return ActionResult.Refused(NO_CARD)
        if (text.isBlank()) return ActionResult.Refused("Write a reply.")
        // One reply at a time: a double tap or a retry never posts twice.
        if (view.replies.any { it.state == "requested" }) {
            return ActionResult.Refused("A reply of this card is not sent yet. Wait for it.")
        }
        val data = InboxReplyRequestedV1(card, newId(time.now()), text.trim(), true)
        return writeWorkspace { path ->
            writer.write(path, "inbox.reply_requested", InboxReplyRequestedV1.serializer(), data)
        }
    }

    /** "Run now": the collecting computer reads the source and sends a batch. */
    suspend fun runInbox(source: String): ActionResult {
        val data = InboxRunRequestedV1(source)
        return writeWorkspace { path ->
            writer.write(path, "inbox.run_requested", InboxRunRequestedV1.serializer(), data)
        }
    }

    /**
     * "Resume session" of a topic session that stopped (openspec agent-session-link, inbox-topics): the
     * person event `inbox.session_requested {source, topic, request, action: resume}` in the workspace
     * log. The collecting computer acts once on each request id.
     */
    suspend fun requestTopicResume(
        source: String,
        topic: String,
    ): ActionResult {
        if (snapshot().sources.none { TopicSessions.sourceId(it) == source }) {
            return ActionResult.Refused("The source is not on this phone.")
        }
        val data =
            try {
                InboxSessionRequestedV1(source, topic, newId(time.now()), "resume")
            } catch (e: SchemaViolation) {
                return ActionResult.Refused("Check the field ${e.field}: ${e.message}")
            }
        return writeWorkspace { path ->
            writer.write(path, "inbox.session_requested", InboxSessionRequestedV1.serializer(), data)
        }
    }

    /**
     * Creates the task of a card: a task always has a project (the draft must name one). The task
     * has the link `inbox:<card>`, then `inbox.task_created` names it on the card.
     */
    suspend fun createTaskFromCard(
        card: String,
        draft: NewTaskDraft,
    ): ActionResult {
        val view = snapshot().cards.firstOrNull { it.card == card } ?: return ActionResult.Refused(NO_CARD)
        if (draft.project.isBlank()) return ActionResult.Refused("Choose a project.")
        // One task for a card: also a task whose inbox.task_created was not written has the link.
        val link = "inbox:$card"
        if (view.tasks.isNotEmpty() || snapshot().tasks.any { link in it.links }) {
            return ActionResult.Refused("This card already has a task.")
        }
        val created = createTask(draft.copy(links = draft.links + link))
        if (created !is ActionResult.Done) return created
        val data = InboxTaskCreatedV1(card, created.task)
        // A refused write keeps the task: its link stops a second task from this card.
        writeWorkspace { path -> writer.write(path, "inbox.task_created", InboxTaskCreatedV1.serializer(), data) }
        return created
    }

    private suspend fun writeWorkspace(block: (String) -> Unit): ActionResult {
        val result = locked(WORKSPACE, block)
        if (result is ActionResult.Done) afterWrite(result.path)
        return result
    }

    /**
     * Writes [images] into the owner folder, then the event with [write] and the records; the images
     * go away again when the event is not written. A scan of each image comes before [afterWrite].
     */
    private suspend fun withImages(
        owner: String,
        images: List<ImageInput>,
        write: suspend (List<Attachment>) -> ActionResult,
    ): ActionResult {
        val store = this.images
        val list =
            if (images.isEmpty() || store == null) {
                emptyList()
            } else {
                try {
                    withContext(io) { store.write(owner, images) }
                } catch (e: java.io.IOException) {
                    return ActionResult.Refused("The phone could not write the image: ${e.message}")
                }
            }
        val result =
            try {
                write(list)
            } catch (e: SchemaViolation) {
                ActionResult.Refused("Check the field ${e.field}: ${e.message}")
            }
        if (result !is ActionResult.Done) {
            store?.let { withContext(io) { it.remove(owner, list) } }
            return result
        }
        if (store != null) for (item in list) store.afterImage(AttachmentWriter.file(owner, item.path))
        afterWrite(result.path)
        return result
    }

    /**
     * Sends free text to the running session of a task: `message.sent {id, text, to_session}`, with the
     * images in `tasks/<task>/artifacts/<phone>/`. A message with images can have no text.
     */
    suspend fun sendMessage(
        task: String,
        text: String,
        images: List<ImageInput> = emptyList(),
    ): ActionResult {
        val view = snapshot().task(task) ?: return ActionResult.Refused("The task is not on this phone.")
        if (text.isBlank() && images.isEmpty()) return ActionResult.Refused("Write a message.")
        val session = view.session?.takeIf { ScreenStates.canMessage(view) }
        if (session == null) return ActionResult.Refused("No session runs for this task. Start a session first.")
        images.problemFor(this.images)?.let { return ActionResult.Refused(it) }
        val id = newId(time.now())
        return withImages(task, images) { list ->
            val records = list.map { MessageSentV1.AttachmentsItem(it.path, it.size, it.sha256, it.type) }
            val data = MessageSentV1(id, text, session.session, attachments = records.ifEmpty { null })
            locked(task) { path -> writer.write(path, "message.sent", MessageSentV1.serializer(), data) }
        }
    }

    /**
     * Asks the session device to stop the running session of a task: the person event
     * `session.stop_requested {session}` (openspec session-options). AW starts no new session until
     * a person starts one.
     */
    suspend fun stopSession(task: String): ActionResult {
        val view = snapshot().task(task) ?: return ActionResult.Refused("The task is not on this phone.")
        val session =
            view.session?.takeIf { ScreenStates.canMessage(view) }
                ?: return ActionResult.Refused("No session runs for this task.")
        val data = SessionStopRequestedV1(session.session)
        return write(task) { path ->
            writer.write(path, "session.stop_requested", SessionStopRequestedV1.serializer(), data)
        }
    }

    /**
     * Archives a task: `task.archived` (openspec task-actions). With a running session, the stop
     * request `session.stop_requested {session}` goes first, so the session device stops it. The
     * confirm of the screen names that device.
     */
    suspend fun archiveTask(task: String): ActionResult {
        val view = snapshot().task(task) ?: return ActionResult.Refused("The task is not on this phone.")
        if (view.archived) return ActionResult.Refused("The task is already archived.")
        val session = view.session?.takeIf { ScreenStates.canMessage(view) }
        return write(task) { path ->
            if (session != null) {
                writer.write(
                    path,
                    "session.stop_requested",
                    SessionStopRequestedV1.serializer(),
                    SessionStopRequestedV1(session.session),
                )
            }
            writer.write(path, "task.archived", TaskArchivedV1.serializer(), TaskArchivedV1())
        }
    }

    /** Makes an archived task active again: `task.unarchived`. AW starts no session until a person starts one. */
    suspend fun unarchiveTask(task: String): ActionResult {
        val view = snapshot().task(task) ?: return ActionResult.Refused("The task is not on this phone.")
        if (!view.archived) return ActionResult.Refused("The task is not archived.")
        return write(task) { path ->
            writer.write(path, "task.unarchived", TaskUnarchivedV1.serializer(), TaskUnarchivedV1())
        }
    }

    /**
     * Creates a task: `task.created` in a new task folder with the next free key that the phone
     * knows. "Start a session now" gives the assignee, the session host and the session options;
     * "Do not start a session" gives none of them, and no session starts (openspec agent-session-link).
     */
    suspend fun createTask(
        draft: NewTaskDraft,
        images: List<ImageInput> = emptyList(),
    ): ActionResult {
        val now = snapshot()
        val assignee = draft.assignee?.trim()?.takeIf { it.isNotEmpty() }
        val options = draft.sessionOptions?.takeIf { assignee != null }
        val project = now.projects.firstOrNull { it.slug == draft.project }
        val problem =
            when {
                draft.firstMessage.isBlank() -> "Write the first message."
                project == null -> "Select a project."
                project.archived -> "${project.slug} is archived: it gets no new tasks."
                else -> options?.problem() ?: images.problemFor(this.images)
            }
        if (problem != null) return ActionResult.Refused(problem)
        val prefix = now.keyPrefix ?: return ActionResult.Refused(NO_KEY_PREFIX)
        val title = draft.title?.trim()?.takeIf { it.isNotEmpty() } ?: Texts.titleFromFirstMessage(draft.firstMessage)
        val task = newId(time.now())
        // The field check; the key comes again in the lock from the newest snapshot and the written keys.
        val data =
            try {
                TaskCreatedV1(
                    key = freeKnownKey(now, prefix),
                    project = draft.project,
                    title = title,
                    firstMessage = draft.firstMessage,
                    assignee = assignee,
                    parent = draft.parent,
                    testServer = draft.testServer?.trim()?.takeIf { it.isNotEmpty() },
                    credentials =
                        draft.credentials
                            .map { it.trim() }
                            .filter { it.isNotEmpty() }
                            .distinct(),
                    sessionOptions = options?.forCreate(),
                    sessionHost = draft.sessionHost?.takeIf { assignee != null },
                    links = draft.links,
                )
            } catch (e: SchemaViolation) {
                return ActionResult.Refused("Check the field ${e.field}: ${e.message}")
            }
        val path = EventWriter.taskLog(task, writer.device)
        return withImages(task, images) { list ->
            val records = list.map { TaskCreatedV1.AttachmentsItem(it.path, it.size, it.sha256, it.type) }
            lock.withLock {
                val fresh = snapshot()
                val freshPrefix = fresh.keyPrefix ?: return@withLock ActionResult.Refused(NO_KEY_PREFIX)
                val key = freeKey(fresh, freshPrefix)
                val event = data.copy(key = key, attachments = records.ifEmpty { null })
                writeLocked(task, path, fresh) { writer.write(it, "task.created", TaskCreatedV1.serializer(), event) }
                    .also { if (it is ActionResult.Done) issue(key, freshPrefix) }
            }
        }
    }

    /**
     * "Start session" and "Start new session…" (openspec agent-session-link): a person `task.assigned`
     * with the assignee `agent@device`, the session host and the session options. Only a person event
     * starts a session. The device of a stopped session ends it with `replaced` before the new claim.
     */
    suspend fun startSession(
        task: String,
        start: SessionStart,
    ): ActionResult {
        val view = snapshot().task(task) ?: return ActionResult.Refused(NO_TASK)
        if (ScreenStates.canMessage(view)) return ActionResult.Refused("A session of this task runs. Stop it first.")
        start.options.problem()?.let { return ActionResult.Refused(it) }
        val data =
            try {
                TaskAssignedV1(start.assignee.trim(), start.sessionHost, start.options.forAssign())
            } catch (e: SchemaViolation) {
                if (e.field != "assignee") return ActionResult.Refused("Check the field ${e.field}: ${e.message}")
                return ActionResult.Refused("Select an agent and a device.")
            }
        return write(task) { path -> writer.write(path, "task.assigned", TaskAssignedV1.serializer(), data) }
    }

    /**
     * "Resume session" (openspec agent-session-link): the person event `session.resume_requested
     * {session}` of the current session. The owner device resumes it; only a stopped session or a
     * session with a pause can resume.
     */
    suspend fun resumeSession(task: String): ActionResult {
        val view = snapshot().task(task) ?: return ActionResult.Refused(NO_TASK)
        val session =
            view.session?.takeIf { AgentSessionView.canResume(view) }
                ?: return ActionResult.Refused("The task has no stopped session.")
        val data = SessionResumeRequestedV1(session.session)
        return write(task) { path ->
            writer.write(path, "session.resume_requested", SessionResumeRequestedV1.serializer(), data)
        }
    }

    /**
     * Writes `task.rekeyed` for each duplicate task key that the phone must change (docs/architecture.md
     * 4.3.3 item 3): the same plan as awd (`rekeyPlan`). One write per task and old key in this process;
     * after a restart, the index has the merged event, so no duplicate is left.
     */
    suspend fun rekeyDuplicates(): List<ActionResult> {
        val results =
            lock.withLock {
                val now = snapshot()
                if (!now.loaded) return emptyList()
                // Like awd: no rekey before the phone knows the key prefix of workspace.yaml.
                val prefix = now.keyPrefix ?: return emptyList()
                val plan =
                    rekeyPlan(
                        now.tasks,
                        prefix,
                        writer.device,
                    ).filter { (it.task to it.from) !in rekeyed }
                // The plan starts at the next free key of the index; a key that this process wrote moves it up.
                val start = keyNumber(freeKey(now, prefix), prefix)
                val planned = plan.firstOrNull()?.let { keyNumber(it.to, prefix) }
                val shift = if (start != null && planned != null) maxOf(0L, start - planned) else 0L
                plan.map { item ->
                    val to = keyNumber(item.to, prefix)?.let { "$prefix-${it + shift}" } ?: item.to
                    val path = EventWriter.taskLog(item.task, writer.device)
                    val result =
                        writeLocked(item.task, path, now) {
                            writer.write(
                                it,
                                "task.rekeyed",
                                TaskRekeyedV1.serializer(),
                                TaskRekeyedV1(item.from, to),
                                by = "aw@${writer.device}",
                            )
                        }
                    // Only a written rekey counts: a failed write runs again at the next snapshot.
                    if (result is ActionResult.Done) {
                        rekeyed.add(item.task to item.from)
                        issue(to, prefix)
                    }
                    result
                }
            }
        results.filterIsInstance<ActionResult.Done>().forEach { afterWrite(it.path) }
        return results
    }

    /**
     * The next free key that [now] knows with [prefix]: above each key of the tasks and each key of the task
     * events, so a key of a removed task is not used again (openspec project-remove).
     */
    private fun freeKnownKey(
        now: WorkspaceSnapshot,
        prefix: String,
    ): String {
        val fromTasks = keyNumber(nextFreeKey(now.tasks, prefix), prefix) ?: 1L
        val fromEvents =
            now.knownKeys
                .mapNotNull { keyNumber(it, prefix) }
                .maxOrNull()
                ?.plus(1) ?: 1L
        return "$prefix-${maxOf(fromTasks, fromEvents)}"
    }

    /** The next free key of [now] with [prefix], above each key that this process wrote. */
    private fun freeKey(
        now: WorkspaceSnapshot,
        prefix: String,
    ): String {
        val known = freeKnownKey(now, prefix)
        val number = keyNumber(known, prefix) ?: return known
        val next = maxOf(number, (issued.maxOrNull() ?: 0L) + 1)
        return "$prefix-$next"
    }

    private fun issue(
        key: String,
        prefix: String,
    ) {
        keyNumber(key, prefix)?.let(issued::add)
    }

    private fun keyNumber(
        key: String,
        prefix: String,
    ): Long? = key.removePrefix("$prefix-").takeIf { key.startsWith("$prefix-") }?.toLongOrNull()

    private suspend fun write(
        task: String,
        block: (String) -> Unit,
    ): ActionResult {
        val result = locked(task, block)
        if (result is ActionResult.Done) afterWrite(result.path)
        return result
    }

    /** Writes one event to the log of [task] ([WORKSPACE]: the workspace log) in [lock], with no [afterWrite]. */
    private suspend fun locked(
        task: String,
        block: (String) -> Unit,
    ): ActionResult {
        val path =
            if (task == WORKSPACE) EventWriter.workspaceLog(writer.device) else EventWriter.taskLog(task, writer.device)
        return lock.withLock { writeLocked(task, path, snapshot(), block) }
    }

    /** Writes one event; the caller holds [lock]. */
    private suspend fun writeLocked(
        task: String,
        path: String,
        now: WorkspaceSnapshot,
        block: (String) -> Unit,
    ): ActionResult {
        // The new event sorts after each event that the phone shows.
        now.lastHlc?.let(writer::observe)
        return withContext(io) {
            try {
                block(path)
                ActionResult.Done(task, path)
            } catch (e: WriteRefusedException) {
                ActionResult.Refused("The phone did not write the event: ${e.message}")
            } catch (e: SchemaViolation) {
                ActionResult.Refused("The phone did not write the event: ${e.message}")
            } catch (e: java.io.IOException) {
                ActionResult.Refused("The phone could not write its log: ${e.message}")
            }
        }
    }

    companion object {
        /** The task of a workspace event in an [ActionResult.Done]: none. */
        const val WORKSPACE = ""

        private const val NO_CARD = "The card is not on this phone."
        private const val ALL_READ = "Each selected card is read."
        private const val ALL_UNREAD = "Each selected card is unread."
        private const val NO_TASK = "The task is not on this phone."

        /** The refusal of a create before the phone has `workspace.yaml` (awd: `not_ready`). */
        const val NO_KEY_PREFIX =
            "The phone does not have workspace.yaml of this workspace yet. Wait for the sync, then try again."
    }
}

/** Null when the images can go with a message of a phone with [writer], else the text for the person. */
private fun List<ImageInput>.problemFor(writer: AttachmentWriter?): String? =
    when {
        isEmpty() -> null
        writer == null -> "This phone cannot send images."
        else -> AttachmentRules.problem(this)
    }

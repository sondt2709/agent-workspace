package com.agentworkspace.android.ui

import android.net.Uri
import android.util.LruCache
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.asImageBitmap
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.agentworkspace.android.AppGraph
import com.agentworkspace.android.ImageReader
import com.agentworkspace.android.PickResult
import com.agentworkspace.control.ActionResult
import com.agentworkspace.control.ArtifactList
import com.agentworkspace.control.ArtifactRequests
import com.agentworkspace.control.ArtifactRow
import com.agentworkspace.control.ArtifactRule
import com.agentworkspace.control.Attachment
import com.agentworkspace.control.AttachmentRules
import com.agentworkspace.control.ImageFiles
import com.agentworkspace.control.LastSessionChoices
import com.agentworkspace.control.Navigator
import com.agentworkspace.control.NewTaskDraft
import com.agentworkspace.control.PairingRefused
import com.agentworkspace.control.PairingState
import com.agentworkspace.control.PairingStatus
import com.agentworkspace.control.ProposalTextSize
import com.agentworkspace.control.ProposalVersions
import com.agentworkspace.control.Route
import com.agentworkspace.control.SessionChoices
import com.agentworkspace.control.SessionChoicesInput
import com.agentworkspace.control.SessionStart
import com.agentworkspace.control.Shortcut
import com.agentworkspace.control.Tab
import com.agentworkspace.control.TerminalPane
import com.agentworkspace.control.TerminalPaneState
import com.agentworkspace.control.ThreadWindow
import com.agentworkspace.control.WidthClass
import com.agentworkspace.control.WorkspaceEntry
import com.agentworkspace.control.WorkspaceNavigation
import com.agentworkspace.control.WorkspaceSnapshot
import com.agentworkspace.control.WorkspaceSwitcher
import com.agentworkspace.engine.PeerStatus
import com.agentworkspace.engine.PendingReason
import com.agentworkspace.engine.SyncResult
import com.agentworkspace.engine.WorkspaceNetwork
import com.agentworkspace.shared.merge.TaskView
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableSharedFlow
import kotlinx.coroutines.flow.SharedFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asSharedFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.drop
import kotlinx.coroutines.flow.filter
import kotlinx.coroutines.flow.flatMapLatest
import kotlinx.coroutines.flow.flow
import kotlinx.coroutines.flow.flowOf
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

/**
 * The state of the app window: the one back stack (it survives a fold, an unfold and a resize), the
 * snapshot of the open workspace, the sync state and the actions. The screens are functions of it.
 */
@OptIn(ExperimentalCoroutinesApi::class)
@Suppress("TooManyFunctions") // One action per screen button; gate-full-context added the artifacts.
class AppViewModel(
    private val graph: AppGraph,
) : ViewModel() {
    val backStack = mutableStateListOf<Route>(Route.Home)
    val navigator = Navigator(backStack)

    /** The width class of the window; the root sets it at each size change. */
    var widthClass by mutableStateOf(WidthClass.COMPACT)

    /** "Show list" of the task page: it stays on when the person opens another task from the list. */
    var taskListOn by mutableStateOf(false)

    /** The workspace that the screens show: the selection of the switcher (it survives a restart). */
    private val workspaceId = graph.switcher.selected

    private val workspaceNavigation = WorkspaceNavigation(graph.switcher, navigator)

    /** The rows of the workspace menu: each joined workspace with its name and "Needs you" count. */
    val workspaces: StateFlow<List<WorkspaceEntry>> =
        graph.switcher.workspaces
            .flatMapLatest { ids ->
                if (ids.isEmpty()) {
                    flowOf(emptyMap())
                } else {
                    combine(ids.map { id -> graph.workspace(id).model.snapshot }) { list ->
                        list.associateBy { it.workspace }
                    }
                }
            }.combine(workspaceId) { snapshots, selected ->
                WorkspaceSwitcher.entries(snapshots.keys.toList(), selected, snapshots)
            }.stateIn(viewModelScope, SharingStarted.WhileSubscribed(STOP_MS), emptyList())

    val snapshot: StateFlow<WorkspaceSnapshot?> =
        workspaceId
            .flatMapLatest { id -> id?.let { graph.workspace(it).model.snapshot } ?: flowOf(null) }
            .stateIn(viewModelScope, SharingStarted.WhileSubscribed(STOP_MS), null)

    /** The time of the "ago" texts, once per second. */
    val now: StateFlow<Long> =
        flow {
            while (true) {
                emit(graph.time.now())
                delay(TICK_MS)
            }
        }.stateIn(viewModelScope, SharingStarted.WhileSubscribed(STOP_MS), graph.time.now())

    /** The sync state of each engine peer, every 5 s while a screen shows. */
    val peers: StateFlow<List<PeerStatus>> =
        flow {
            while (true) {
                emit(runCatching { graph.engine.status() }.getOrDefault(emptyList()))
                delay(PEERS_MS)
            }
        }.stateIn(viewModelScope, SharingStarted.WhileSubscribed(STOP_MS), emptyList())

    val engineState = graph.engine.state
    val pushState = graph.push.state

    /**
     * True when the phone replaced a device key that it could not read. Declared before the init block:
     * init calls resumed(), which writes it.
     */
    var keyReplaced by mutableStateOf(graph.keyReplaced.exists())
        private set

    var batteryRestricted by mutableStateOf(graph.battery.isRestricted())
        private set

    var syncing by mutableStateOf(false)
        private set

    /** The result line of the last "Sync now". */
    var syncText by mutableStateOf<String?>(null)
        private set

    private val messageFlow = MutableSharedFlow<String>(extraBufferCapacity = 8)

    /** The short texts for the snackbar: a refused action, a sent answer. */
    val messages: SharedFlow<String> = messageFlow.asSharedFlow()

    /** The open or the last pairing of this phone. */
    val pairing: StateFlow<PairingStatus?> = graph.pairing.status

    /** The slug of a phone that paired before: a later join keeps it (null before the first pairing). */
    val storedSlug: String?
        get() = graph.pairing.storedSlug()

    /** True while a join call runs (the engine starts). */
    var joining by mutableStateOf(false)
        private set

    val credentialAddAvailable: Boolean
        get() = workspaceId.value?.let { graph.workspace(it).outbox.available } ?: false

    init {
        // A finished pairing: the switcher selects the new workspace (AppGraph); read the list again.
        viewModelScope.launch { pairing.collect { if (it?.state == PairingState.DONE) resumed() } }
        // A join that ends while the screens show: the new workspace and the root of the open tab. The
        // first value is skipped: a join that ended before this window must not change the selection.
        viewModelScope.launch {
            pairing
                .drop(1)
                .filter { it?.state == PairingState.DONE }
                .collect { status -> status?.let { workspaceNavigation.joined(it.workspaceId) } }
        }
    }

    /** Shows another joined workspace; the back stack goes back to the root of the open tab. */
    fun switchWorkspace(id: String) {
        if (!workspaceNavigation.switchTo(id)) messageFlow.tryEmit("This workspace is not on this phone")
    }

    /** Joins a workspace with a pairing code (docs/phase-1.md 7). */
    fun join(
        code: String,
        name: String,
    ) {
        if (joining) return
        joining = true
        viewModelScope.launch {
            try {
                graph.pairing.join(code, name)
            } catch (e: PairingRefused) {
                messageFlow.tryEmit(e.message.orEmpty())
            } catch (e: CancellationException) {
                throw e
            } catch (
                @Suppress("TooGenericExceptionCaught") e: Exception,
            ) {
                // Any other error is a message on the screen, never a stop of the app.
                messageFlow.tryEmit("The pairing did not start (${e.message}): try again")
            } finally {
                joining = false
            }
        }
    }

    fun cancelPairing() {
        viewModelScope.launch { graph.pairing.cancel() }
    }

    fun message(text: String) {
        messageFlow.tryEmit(text)
    }

    /** The person read the warning of the replaced device key. */
    fun dismissKeyReplaced() {
        graph.keyReplaced.delete()
        keyReplaced = false
    }

    /** The app came to the front: read the workspaces, the battery mode and the key mark again. */
    fun resumed() {
        graph.switcher.refresh()
        batteryRestricted = graph.battery.isRestricted()
        keyReplaced = graph.keyReplaced.exists()
        // A failed push registration registers again at the next snapshot (review phone-workspaces M1).
        viewModelScope.launch { graph.push.registrations.retryFailed() }
    }

    fun batterySettings() = graph.battery.settingsIntent()

    fun select(tab: Tab) = navigator.select(tab)

    /** Opens a task: next to the Tasks list from the Tasks tab, else the full task page (phone-desktop-parity). */
    fun openTask(id: String) = navigator.openTask(id)

    /** A notification tap: the workspace of the push, then `[Inbox, TaskPage(id)]`, or `[Inbox]` with no task. */
    fun openFromPush(
        workspace: String?,
        task: String?,
    ) {
        if (!workspaceNavigation.openFromPush(workspace, task)) message("This workspace is not on this phone")
    }

    fun back(): Boolean = navigator.back()

    /** Runs a keyboard shortcut. False when the key is not a shortcut here. */
    fun shortcut(shortcut: Shortcut): Boolean =
        when (shortcut) {
            Shortcut.NEW_TASK -> true.also { navigator.open(Route.NewTask) }
            Shortcut.SYNC_NOW -> true.also { syncNow() }
            Shortcut.CLOSE -> back()
        }

    fun syncNow() {
        if (syncing) return
        syncing = true
        viewModelScope.launch {
            try {
                syncText = describe(graph.engine.syncNow())
            } finally {
                syncing = false
            }
        }
    }

    private fun describe(result: SyncResult): String {
        result.stopped?.let { return it }
        if (result.ok) {
            val count = result.peers.size
            return if (count == 0) "No device to sync with yet" else "Synced with $count devices"
        }
        return result.pending.joinToString("; ") { p ->
            val why = if (p.reason == PendingReason.OFFLINE) "offline" else "timed out"
            "${p.device}: ${p.items} changes not synced ($why)"
        }
    }

    private fun act(
        done: String?,
        block: suspend (AppGraph.WorkspaceGraph) -> ActionResult,
        onEnd: () -> Unit = {},
        then: (ActionResult.Done) -> Unit = {},
    ) {
        val id = workspaceId.value
        if (id == null) {
            messageFlow.tryEmit("This phone has no workspace yet")
            onEnd()
            return
        }
        viewModelScope.launch {
            try {
                when (val result = block(graph.workspace(id))) {
                    is ActionResult.Done -> {
                        done?.let(messageFlow::tryEmit)
                        then(result)
                    }

                    is ActionResult.Refused -> {
                        messageFlow.tryEmit(result.message)
                    }
                }
            } finally {
                onEnd()
            }
        }
    }

    fun answer(
        task: String,
        gate: String,
        answer: String,
        comment: String?,
        sent: () -> Unit = {},
    ) = act(null, { it.actions.answerGate(task, gate, answer, comment) }) { sent() }

    fun sendMessage(
        task: String,
        text: String,
        images: AttachmentDraft? = null,
        sent: () -> Unit,
    ) {
        val inputs = images?.inputs.orEmpty()
        act("Message sent", { it.actions.sendMessage(task, text, inputs) }) {
            images?.clear()
            sent()
        }
    }

    /**
     * "Start session" of the Start session screen: a person `task.assigned` (openspec agent-session-link).
     * The screen closes when it is still the top screen.
     */
    fun startSession(
        task: String,
        start: SessionStart,
    ) = act("Start requested on ${start.assignee.substringAfter('@')}", { it.actions.startSession(task, start) }) {
        navigator.close(Route.StartSession(task))
    }

    /** "Resume session": the owner device resumes the current session (openspec agent-session-link). */
    fun resumeSession(task: String) = act("Resume requested", { it.actions.resumeSession(task) })

    /** The last session choices of a project, from the index (openspec agent-session-link). */
    suspend fun sessionChoices(project: String?): SessionChoices {
        val id = workspaceId.value ?: return LastSessionChoices.of(SessionChoicesInput.EMPTY)
        return graph.workspace(id).model.sessionChoices(project)
    }

    /** Stop session: the session device stops the running session (openspec session-options). */
    fun stopSession(task: String) = act("Stop requested", { it.actions.stopSession(task) })

    /** Archive task: a running session gets a stop request first (openspec task-actions). */
    fun archiveTask(task: String) = act("Archived", { it.actions.archiveTask(task) })

    fun unarchiveTask(task: String) = act("Unarchived", { it.actions.unarchiveTask(task) })

    // ---- The Inbox (openspec inbox-mattermost) ----

    fun setCard(
        card: String,
        read: Boolean? = null,
        done: Boolean? = null,
        category: String? = null,
    ) = act(null, { it.actions.setCard(card, read, done, category) })

    private val markedReadFlow = MutableSharedFlow<List<String>>(extraBufferCapacity = 1)

    /** The cards that "Mark read" of the selection changed, for the notice with "Undo". */
    val markedRead: SharedFlow<List<String>> = markedReadFlow.asSharedFlow()

    fun markRead(cards: List<String>) =
        act(null, { it.actions.setCardsRead(cards, true) { changed -> markedReadFlow.tryEmit(changed) } })

    fun undoRead(cards: List<String>) = act(null, { it.actions.setCardsRead(cards, false) })

    fun askCard(
        card: String,
        text: String,
        images: AttachmentDraft? = null,
    ) {
        val inputs = images?.inputs.orEmpty()
        act("Question sent", { it.actions.askCard(card, text, inputs) }) { images?.clear() }
    }

    fun replyCard(
        card: String,
        text: String,
    ) = act("Reply sent to the collecting computer", { it.actions.replyCard(card, text) })

    fun runInbox(source: String) = act("Run requested", { it.actions.runInbox(source) })

    /** "Resume session" of a topic session that stopped. */
    fun resumeTopic(
        source: String,
        topic: String,
    ) = act("Request sent to the collecting computer", { it.actions.requestTopicResume(source, topic) })

    fun setCardProject(
        card: String,
        project: String?,
    ) = act(null, { it.actions.setCardProject(card, project) })

    fun setCardValid(card: String) = act(null, { it.actions.setCardValid(card) })

    // ---- The images of a message (openspec image-attachments) ----

    /** The chosen images of each box: `task:<id>`, `new` or `card:<id>`. A rotation keeps them. */
    private val drafts = mutableMapOf<String, AttachmentDraft>()

    /** The images of the box [key] and the reads of a pick. */
    fun imageBox(key: String): ImageBox {
        val draft = drafts.getOrPut(key) { AttachmentDraft() }
        return ImageBox(draft, { pickImages(draft, it) }, { messageFlow.tryEmit(it) })
    }

    /** Reads the picked images off the main thread; a large one gets smaller (design decision D3). */
    private fun pickImages(
        draft: AttachmentDraft,
        uris: List<Uri>,
    ) {
        val (count, problem) = AttachmentRules.fit(draft.images.size + draft.pending, uris.size)
        problem?.let(messageFlow::tryEmit)
        draft.pending += count
        viewModelScope.launch {
            for (uri in uris.take(count)) {
                val result =
                    withContext(Dispatchers.IO) {
                        try {
                            graph.imageReader.read(uri)
                        } catch (e: CancellationException) {
                            throw e
                        } catch (
                            @Suppress("TooGenericExceptionCaught") e: Exception,
                        ) {
                            PickResult.Refused("AW could not read the image: ${e.message}")
                        }
                    }
                draft.pending--
                when (result) {
                    is PickResult.Ok -> draft.images.add(PickedImage(result.input, result.thumb?.asImageBitmap()))
                    is PickResult.Refused -> messageFlow.tryEmit(result.message)
                }
            }
        }
    }

    /** The decoded thumbnails: a row that scrolls back shows its image in the first frame. */
    private val thumbs = LruCache<String, ImageBitmap>(THUMB_CACHE)

    /** The images of the thread and the Inbox chat of the open workspace. */
    val images: ImageSource =
        object : ImageSource {
            override suspend fun row(
                owner: String,
                image: Attachment,
            ): ArtifactRow? {
                val ws = workspaceId.value ?: return null
                return withContext(Dispatchers.IO) {
                    ArtifactList.image(
                        owner,
                        image,
                        graph.artifactRequests.read(ws).toSet(),
                        ArtifactList.localSize(graph.workspace(ws).files),
                    )
                }
            }

            override suspend fun bitmap(
                row: ArtifactRow,
                maxPx: Int,
            ): ImageBitmap? {
                val ws = workspaceId.value ?: return null
                val key = "$ws/${row.file}/$maxPx"
                thumbs.get(key)?.let { return it }
                val bitmap =
                    withContext(Dispatchers.IO) {
                        ImageFiles
                            .read(
                                graph.workspace(ws).root,
                                row,
                            )?.let { ImageReader.decode(it, maxPx) }
                            ?.asImageBitmap()
                    }
                if (bitmap != null && maxPx == ImageReader.THUMB_PX) thumbs.put(key, bitmap)
                return bitmap
            }

            override fun cached(
                owner: String,
                image: Attachment,
            ): ImageBitmap? {
                val ws = workspaceId.value ?: return null
                return thumbs.get("$ws/tasks/$owner/${image.path}/${ImageReader.THUMB_PX}")
            }

            override fun download(row: ArtifactRow): Boolean = requestDownload(row)
        }

    /** One create at a time, as for a new task: a double tap makes one task. */
    fun createTaskFromCard(
        card: String,
        draft: NewTaskDraft,
    ) {
        if (creating) return
        creating = true
        act("Task created", { it.actions.createTaskFromCard(card, draft) }, onEnd = { creating = false }) { done ->
            openTask(done.task)
        }
    }

    /** True while a create runs: the button is off, so a double tap makes one task (android-ui M3). */
    var creating by mutableStateOf(false)
        private set

    fun createTask(
        draft: NewTaskDraft,
        images: AttachmentDraft? = null,
    ) {
        if (creating) return
        creating = true
        val inputs = images?.inputs.orEmpty()
        act("Task created", { it.actions.createTask(draft, inputs) }, onEnd = { creating = false }) { done ->
            images?.clear()
            // The person can have left the form: then the open screen stays (android-ui L3).
            if (navigator.close(Route.NewTask)) openTask(done.task)
        }
    }

    /** Seals the value into the outbox; the array is cleared in every case. */
    fun addCredential(
        name: String,
        value: CharArray,
    ) = act("Credential sealed for the computers", { ws ->
        val snapshot = ws.model.snapshot.value
        ws.outbox.add(snapshot.phone, name, value, ws.outbox.recipients(snapshot.records))
    }) { navigator.close(Route.AddCredential) }

    /** The thread window of a task, read from the index: the newest `limit` events (fix list 0-20). */
    suspend fun thread(
        task: String,
        limit: Int,
    ): ThreadWindow = workspaceId.value?.let { graph.workspace(it).model.thread(task, limit) } ?: ThreadWindow.EMPTY

    /**
     * The full text of a proposal version: its synced file (the file of its event, else
     * `proposal/v<n>.md` or `approach/v<n>.md`), or null (openspec proposal-and-discussion).
     */
    suspend fun proposalText(
        task: String,
        version: Long,
        file: String?,
    ): String? =
        withContext(Dispatchers.IO) {
            workspaceId.value?.let { ProposalVersions.text(graph.workspace(it).files, task, version, file) }
        }

    /** The text size of the proposals in dp: the file `proposal-text-px`, read once at the start. */
    var proposalTextSize by mutableStateOf(graph.proposalText.size())
        private set

    /** A+ ([larger] true) or A−: the new size shows at once and is kept in its file. */
    fun changeProposalTextSize(larger: Boolean) {
        val size = ProposalTextSize.change(proposalTextSize, larger)
        proposalTextSize = size
        viewModelScope.launch(Dispatchers.IO) { graph.proposalText.set(size) }
    }

    /** The artifacts of a task with their state on this phone (docs/phase-1.md 10.3). */
    suspend fun artifacts(task: String): List<ArtifactRow> {
        val ws = workspaceId.value ?: return emptyList()
        val rows = graph.workspace(ws).model.artifactEvents(task)
        return withContext(Dispatchers.IO) {
            ArtifactList.of(
                task,
                rows,
                graph.artifactRequests.read(ws).toSet(),
                ArtifactList.localSize(graph.workspace(ws).files),
            )
        }
    }

    /** The switch "Use mobile data for artifacts" (off by default). */
    var mobileData by mutableStateOf(graph.mobileData.allowed())
        private set

    fun setMobileDataAllowed(on: Boolean) {
        viewModelScope.launch(Dispatchers.IO) { graph.mobileData.set(on) }
        mobileData = on
    }

    // The download of the image source: the same request as an artifact Download.
    private fun requestDownload(row: ArtifactRow): Boolean = download(row)

    /** The count of saved Relay and Discovery choices: Devices reads the choices again after a save. */
    var networkSaves by mutableIntStateOf(0)
        private set

    /** The Relay and Discovery choices of this phone for a workspace (openspec sync-relay-discovery). */
    fun network(workspace: String): WorkspaceNetwork = graph.networkChoices.read(workspace)

    /** Save of a Relay or Discovery dialog: the file, then the engine options and the peers at once. */
    fun saveNetwork(
        workspace: String,
        network: WorkspaceNetwork,
    ) {
        viewModelScope.launch {
            withContext(Dispatchers.IO) { graph.networkChoices.write(workspace, network) }
            networkSaves++
            runCatching { withContext(Dispatchers.IO) { graph.applyNetwork() } }
                .onFailure { messageFlow.tryEmit("The sync engine gets the new choice at its next start.") }
        }
    }

    /** Download: the network rule, then the request and the new ignore list of the engine. */
    fun download(row: ArtifactRow): Boolean {
        val ws = workspaceId.value ?: return false
        val refused = ArtifactRule.check(graph.network.metered(), graph.mobileData.allowed())
        if (refused != null) {
            messageFlow.tryEmit(refused)
            return false
        }
        if (!ArtifactRequests.REQUEST.matches(row.request)) {
            messageFlow.tryEmit("AW cannot download ${row.name}: the path is not an artifact path.")
            return false
        }
        viewModelScope.launch {
            val added = withContext(Dispatchers.IO) { graph.artifactRequests.add(ws, row.request) }
            if (!added) return@launch
            runCatching { graph.engine.applyIgnores(ws) }
            messageFlow.tryEmit("Downloading ${row.name}")
        }
        return true
    }

    /** Open: a downloaded artifact in an app of the phone. */
    fun openArtifact(row: ArtifactRow) {
        val ws = workspaceId.value ?: return
        graph.artifactOpener.open(graph.workspace(ws).root, row)?.let { messageFlow.tryEmit(it) }
    }

    /** The newest synced terminal snapshot of a task (openspec task-terminal-view), read off the main thread. */
    suspend fun terminal(task: TaskView): TerminalPaneState =
        withContext(Dispatchers.IO) {
            workspaceId.value?.let { TerminalPane.read(graph.workspace(it).files, task, graph.time.now()) }
                ?: TerminalPaneState(null, null, TerminalPane.EMPTY)
        }

    private companion object {
        const val STOP_MS = 5_000L
        const val TICK_MS = 1_000L
        const val PEERS_MS = 5_000L

        /** The thumbnails in memory: about 150 KiB each. */
        const val THUMB_CACHE = 48
    }
}

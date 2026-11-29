package com.agentworkspace.control

import com.agentworkspace.shared.merge.SessionOptions
import com.agentworkspace.shared.merge.SessionView
import com.agentworkspace.shared.merge.TaskView
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.contentOrNull

/** The Activity card of the agent session of a task (openspec agent-session-link). */
sealed interface SessionCard {
    /** "No agent session" with "Start session…". */
    data object None : SessionCard

    /** "Session stopped on <device>: <cause>" with "Resume session" and "Start new session…". */
    data class Stopped(
        val device: String,
        val cause: String,
        /** The current session for "Resume session"; null with no session. */
        val session: String?,
        /** The reset time of a usage limit (ISO), else null. */
        val resetsAt: String?,
    ) : SessionCard {
        val title: String get() = "Session stopped on $device: $cause"

        /** "The limit resets at <time>." for a usage limit, else null. */
        val resetLine: String? get() = resetsAt?.let { "The limit resets at ${it.take(TIME_END).replace('T', ' ')}." }
    }

    private companion object {
        /** The end of the minutes in an ISO time: `2026-11-29T18:00`. */
        const val TIME_END = 16
    }
}

/** One row of the group "Agent session": a label and its value. */
data class SessionRow(
    val label: String,
    val value: String,
)

/**
 * The agent session of a task on the task page (openspec agent-session-link): the Activity card,
 * the group "Agent session" of the properties and its actions. The same rules as the desktop
 * (`sessionCard`, `stopCause`, `linkRows` of agent-session-model.ts).
 */
object AgentSessionView {
    private const val RUNNING = "running"
    private const val ENDED = "ended"

    /** The end reasons that wait for a person: the card "Session stopped". */
    private val STOPPED = setOf("crashed", "stopped", "device_restart")

    /** The text of the cause of a stop: the end reason of the session. */
    fun stopCause(reason: String?): String =
        when (reason) {
            "crashed" -> "the agent exited"
            "stopped" -> "stopped by a person"
            "device_restart" -> "the device restarted"
            else -> (reason ?: "unknown").replace('_', ' ')
        }

    /**
     * "No agent session" for an open task with no session that waits for no start (no assignee, or
     * a start that failed); "Session stopped" when the current session stopped or crashed, or a pause
     * needs the person (a usage limit too, with its reset time).
     */
    fun card(task: TaskView): SessionCard? {
        if (task.stage == "done" || task.archived) return null
        val session = task.session
        stopped(task)?.let { return it }
        if (session != null) return null
        val failure = task.startFailure
        return if (task.assignee == null || (failure != null && !failure.retrying)) SessionCard.None else null
    }

    /** "Session stopped": a pause that needs the person or a usage limit, or a stopped or crashed session. */
    private fun stopped(task: TaskView): SessionCard.Stopped? {
        val session = task.session
        val pause = task.paused
        val usageLimit = pause?.cause?.startsWith("usage_limit") == true
        if (pause != null && (pause.needsHuman || usageLimit)) {
            return SessionCard.Stopped(
                device = session?.device ?: task.owner.orEmpty(),
                cause = Texts.pauseText(pause.cause),
                session = session?.session,
                resetsAt = if (usageLimit) pause.resumesAt else null,
            )
        }
        if (session == null || session.state != ENDED || session.reason !in STOPPED) return null
        return SessionCard.Stopped(session.device, stopCause(session.reason), session.session, null)
    }

    /** "Resume session" fits a current session that ended, or that runs with a pause. */
    fun canResume(task: TaskView): Boolean {
        val session = task.session ?: return false
        if (task.archived) return false
        return session.state != RUNNING || task.paused != null
    }

    /** "Start session…" and "Start new session…" fit an open task with no running session. */
    fun canStart(task: TaskView): Boolean = !task.archived && task.stage != "done" && !ScreenStates.canMessage(task)

    /** The state row: "Running", "Stopped: <cause>", or "No session". */
    fun state(task: TaskView): String {
        val session = task.session ?: return "No session"
        task.paused?.let { return "Stopped: ${Texts.pauseText(it.cause)}" }
        return if (session.state == RUNNING) "Running" else "Stopped: ${stopCause(session.reason)}"
    }

    /**
     * The rows of the group "Agent session": State, Agent, Device, Runs in, each link field of the
     * host and agent plugins with its label, Works in, Permissions and the agent options.
     */
    fun rows(
        task: TaskView,
        snapshot: WorkspaceSnapshot,
    ): List<SessionRow> {
        val session = task.session ?: return listOf(SessionRow("State", state(task)))
        val offer =
            AgentSessionForm.offer(
                snapshot,
                session.device,
                AgentSessionForm.computers(snapshot, task.project),
                AgentSessionForm.defaultAgent(snapshot, task.project),
            )
        val agentName = task.assignee?.substringBefore('@')?.takeIf { it.isNotEmpty() } ?: offer.agents.first().name
        val agent = offer.agents.firstOrNull { it.name == agentName }
        val host = offer.hosts.firstOrNull { it.name == session.host }
        val projectMode = SessionOptionRows.projectMode(task, snapshot.projects)
        val next = SessionOptionRows.next(task, projectMode)
        return buildList {
            add(SessionRow("State", state(task)))
            add(SessionRow("Agent", agent?.label ?: agentName))
            add(SessionRow("Device", session.device))
            add(SessionRow("Runs in", host?.label ?: session.host))
            addAll(linkRows(session, agent, host))
            add(SessionRow("Works in", worksIn(session, next.workIn, next.folder)))
            add(SessionRow("Permissions", SessionOptionTexts.modeLabel(SessionOptionRows.mode(task, projectMode))))
            if (agent != null) {
                for (option in agent.options) {
                    add(SessionRow(option.label, optionText(option, next.agentOptions[option.key] as? JsonPrimitive)))
                }
            }
        }
    }

    /**
     * The link rows of a session: the fields of the host, then of the agent, in the order of their
     * description. A key with no description shows with the key as its label.
     */
    fun linkRows(
        session: SessionView,
        agent: AgentPlugin?,
        host: HostPlugin?,
    ): List<SessionRow> =
        rowsOf(session.hostRef, host?.link.orEmpty()) + rowsOf(session.agentRef, agent?.link.orEmpty())

    /** The value of an option as the form shows it: "On", "Off" or the label of the choice. */
    fun optionText(
        option: PluginOption,
        value: JsonPrimitive?,
    ): String {
        val v = option.valueOf(value)
        return if (option.kind == PluginOption.BOOLEAN) {
            if (v.contentOrNull == "true") "On" else "Off"
        } else {
            option.choices.firstOrNull { it.value == v.contentOrNull }?.label ?: v.contentOrNull.orEmpty()
        }
    }

    private fun rowsOf(
        ref: Map<String, String>?,
        fields: List<LinkField>,
    ): List<SessionRow> {
        if (ref == null) return emptyList()
        val known = fields.mapNotNull { f -> ref[f.key]?.takeIf { it.isNotEmpty() }?.let { SessionRow(f.label, it) } }
        val rest =
            ref
                .filter { (k, v) ->
                    v.isNotEmpty() && fields.none { it.key == k }
                }.map { SessionRow(it.key, it.value) }
        return known + rest
    }

    private fun worksIn(
        session: SessionView,
        workIn: String,
        folder: String?,
    ): String =
        session.cwd?.let { cwd -> cwd + session.branch?.let { " · branch $it" }.orEmpty() }
            ?: when (workIn) {
                SessionOptions.FOLDER -> folder ?: SessionOptionTexts.workInLabel(SessionOptions.FOLDER)
                else -> SessionOptionTexts.workInLabel(workIn)
            }
}

/** The state of the triage session of a source (openspec agent-session-link, inbox-triage). */
data class TriageSessionState(
    val source: String,
    /** The collecting device, or null. */
    val device: String?,
    /** `running`, `stopped` or `crashed`; `stopped` when the health has no session yet. */
    val state: String,
    val cause: String?,
) {
    /** The state line: "Running on macbook-pro", "Stopped", "Stopped: the agent exited". */
    val text: String
        get() {
            val on = device?.let { " on $it" }.orEmpty()
            return when (state) {
                TriageSession.RUNNING -> "Running$on"
                TriageSession.CRASHED -> "Stopped$on: ${cause ?: "the agent exited"}"
                else -> "Stopped$on" + cause?.let { ": $it" }.orEmpty()
            }
        }

    /** The action of the button: `stop` for a running session, `resume` after a crash, else `start`. */
    val action: String
        get() =
            when (state) {
                TriageSession.RUNNING -> TriageSession.STOP
                TriageSession.CRASHED -> TriageSession.RESUME
                else -> TriageSession.START
            }

    /** The fixed label of the button of [action]. */
    val actionLabel: String
        get() =
            when (action) {
                TriageSession.STOP -> "Stop session"
                TriageSession.RESUME -> "Resume session"
                else -> "Start session"
            }

    /** "Run now" sends a batch only to a running session. */
    val canRun: Boolean get() = state == TriageSession.RUNNING
}

object TriageSession {
    const val START = "start"
    const val RESUME = "resume"
    const val STOP = "stop"
    val ACTIONS = setOf(START, RESUME, STOP)

    const val RUNNING = "running"
    const val CRASHED = "crashed"

    /** The `source` of a source view. */
    fun sourceId(source: JsonObject): String? = (source["source"] as? JsonPrimitive)?.contentOrNull

    /** The triage session of [source] from the `health.yaml` `inbox.session` of the collecting device. */
    fun of(
        source: JsonObject,
        snapshot: WorkspaceSnapshot,
    ): TriageSessionState? {
        val id = sourceId(source) ?: return null
        val device = (source["collector"] as? JsonPrimitive)?.contentOrNull
        val inbox = device?.let { snapshot.health[it]?.get("inbox") as? JsonObject }
        val session =
            inbox?.takeIf { (it["source"] as? JsonPrimitive)?.contentOrNull == id }?.get(
                "session",
            ) as? JsonObject
        val state = (session?.get("state") as? JsonPrimitive)?.contentOrNull ?: "stopped"
        val cause = (session?.get("cause") as? JsonPrimitive)?.contentOrNull
        return TriageSessionState(id, device, state, cause)
    }
}

package com.agentworkspace.control

import com.agentworkspace.shared.merge.SessionOptions
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.booleanOrNull

/** One `task.created` or `task.assigned` event of the project, as the log has it. */
data class SessionChoiceEvent(
    val type: String,
    val hlc: String,
    val dev: String,
    val by: String,
    val data: JsonObject,
)

/** The agent and host names of the `health.yaml` of a device. */
data class DevicePluginNames(
    val agents: List<String>,
    val hosts: List<String>,
)

/** The input of [LastSessionChoices.of]: the shape of the cases of `contracts/fixtures/session-choices`. */
data class SessionChoicesInput(
    val projectDevices: List<String>,
    /** The names of the health of each device; a device with no health is absent. */
    val devices: Map<String, DevicePluginNames>,
    val testServers: List<String>,
    val credentials: List<String>,
    val events: List<SessionChoiceEvent>,
) {
    companion object {
        /** No project, no device and no event: the defaults of the rule. */
        val EMPTY = SessionChoicesInput(emptyList(), emptyMap(), emptyList(), emptyList(), emptyList())
    }
}

/** The last session choices of a project: what New task and Start session preselect. */
data class SessionChoices(
    /** "Start a session now" (true) or "Do not start a session" (false). */
    val start: Boolean,
    val agent: String?,
    val device: String?,
    val sessionHost: String?,
    val sessionOptions: SessionOptionsDraft,
    val testServer: String?,
    val credentials: List<String>,
)

/** The rule `lastSessionChoices` of `shared/client` (openspec agent-session-link, design decision 7). */
object LastSessionChoices {
    private const val CREATED = "task.created"
    private const val ASSIGNED = "task.assigned"

    /** The session options with no event of a person: skip permissions in a worktree. */
    val DEFAULT_OPTIONS = SessionOptionsDraft(permissionMode = SessionOptions.SKIP)

    /**
     * The last choices of a person in the project. Only events by `human@<device>` count, and the
     * newest is the greatest HLC. A value that is not valid any more falls back to the default.
     */
    fun of(input: SessionChoicesInput): SessionChoices {
        val events = input.events.filter { it.by.startsWith("human@") && (it.type == CREATED || it.type == ASSIGNED) }
        val created = newest(events.filter { it.type == CREATED })
        val started = newest(events.filter { text(it.data["assignee"]) != null })
        val testServer = text(created?.data?.get("test_server"))
        val credentials =
            (created?.data?.get("credentials") as? JsonArray)
                ?.mapNotNull { text(it) }
                ?.filter { it in input.credentials }
                .orEmpty()

        val (agent, device, host) = agentFields(input, started)
        return SessionChoices(
            start = created?.let { text(it.data["assignee"]) != null } ?: true,
            agent = agent,
            device = device,
            sessionHost = host,
            sessionOptions = started?.let { optionsOf(it.data["session_options"]) } ?: DEFAULT_OPTIONS,
            testServer = testServer?.takeIf { it in input.testServers },
            credentials = credentials,
        )
    }

    /**
     * The agent, the device and the host of the newest start [started] of a person. A device that is
     * not in the project gives the first device with its first agent and host, because the earlier
     * agent and host were for another device. An agent or a host that the device does not report gives
     * the first one; a device with no health uses the health of the first device that has one.
     */
    private fun agentFields(
        input: SessionChoicesInput,
        started: SessionChoiceEvent?,
    ): Triple<String?, String?, String?> {
        val devices = input.projectDevices
        if (devices.isEmpty()) return Triple(null, null, null)
        val chosen = started?.let { split(text(it.data["assignee"]).orEmpty()) }?.takeIf { it.second in devices }
        val device = chosen?.second ?: devices.first()
        var agent = chosen?.first
        var host = chosen?.let { text(started.data["session_host"]) }
        val health = input.devices[device] ?: devices.firstNotNullOfOrNull { input.devices[it] }
        if (health != null) {
            if (agent == null || agent !in health.agents) agent = health.agents.firstOrNull()
            if (host == null || host !in health.hosts) host = health.hosts.firstOrNull()
        }
        return Triple(agent, device, host)
    }

    /**
     * The input of [of] for a project on the phone: the computers of the project, the plugin names
     * of their health, the test servers of `project.yaml`, the credential names that the phone knows,
     * and [events] (each `task.created` and `task.assigned` of the tasks of the project).
     */
    fun input(
        snapshot: WorkspaceSnapshot,
        project: String?,
        events: List<SessionChoiceEvent>,
    ): SessionChoicesInput {
        val devices = AgentSessionForm.computers(snapshot, project)
        return SessionChoicesInput(
            projectDevices = devices,
            devices =
                devices
                    .mapNotNull { d ->
                        AgentSessionForm.plugins(snapshot.health[d])?.let { (agents, hosts) ->
                            d to DevicePluginNames(agents.map { it.name }, hosts.map { it.name })
                        }
                    }.toMap(),
            testServers = ScreenStates.testServers(snapshot, project),
            credentials = NewTaskChoices.credentialNames(snapshot),
            events = events,
        )
    }

    private fun newest(events: List<SessionChoiceEvent>): SessionChoiceEvent? =
        events.maxWithOrNull(compareBy<SessionChoiceEvent> { it.hlc }.thenBy { it.dev })

    private fun text(value: JsonElement?): String? = (value as? JsonPrimitive)?.takeIf { it.isString }?.content

    private fun bool(value: JsonElement?): Boolean? = (value as? JsonPrimitive)?.takeIf { !it.isString }?.booleanOrNull

    /** The agent and the device of `agent@device`, or null. */
    private fun split(assignee: String): Pair<String, String>? {
        val at = assignee.indexOf('@')
        if (at <= 0 || at == assignee.length - 1) return null
        return assignee.substring(0, at) to assignee.substring(at + 1)
    }

    /**
     * The session options of an event, always with each key: a missing key is its default, and
     * `permission_mode` null is the project default. An older `agent_teams` with no
     * `agent_options.agent_teams` becomes `agent_options.agent_teams` (`effectiveAgentOptions`).
     */
    private fun optionsOf(value: JsonElement?): SessionOptionsDraft {
        val o = value as? JsonObject ?: return DEFAULT_OPTIONS
        val mode = text(o["permission_mode"])?.takeIf { it in SessionOptionTexts.MODES }
        val workIn = text(o["work_in"])?.takeIf { it in SessionOptionTexts.WORK_IN } ?: SessionOptions.WORKTREE
        val agentOptions =
            (o["agent_options"] as? JsonObject)
                ?.mapNotNull { (k, v) -> (v as? JsonPrimitive)?.takeIf { it !is JsonNull }?.let { k to it } }
                ?.toMap()
                .orEmpty()
        val teams = bool(o[SessionOptionsDraft.AGENT_TEAMS])
        val withTeams =
            if (teams == true && SessionOptionsDraft.AGENT_TEAMS !in agentOptions) {
                agentOptions + (SessionOptionsDraft.AGENT_TEAMS to JsonPrimitive(true))
            } else {
                agentOptions
            }
        return SessionOptionsDraft(
            permissionMode = mode,
            workIn = workIn,
            folder = text(o["folder"]).orEmpty(),
            switchBranch = bool(o["switch_branch"]) ?: true,
            agentOptions = withTeams,
        )
    }
}

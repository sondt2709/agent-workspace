package com.agentworkspace.control

import com.agentworkspace.shared.merge.ProjectView
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.booleanOrNull
import kotlinx.serialization.json.contentOrNull

// The section "Agent session" of New task and Start session on the phone (openspec agent-session-link):
// the agents, the session hosts and the options that the plugins of a device describe in its
// health.yaml, and the form from the last choices of the project. The same rules as
// desktop/src/renderer/src/agent-session-model.ts.

/** One choice of a `choice` option of an agent plugin. */
data class PluginChoice(
    val value: String,
    val label: String,
)

/** One option of an agent plugin (`describe().options`): `boolean` or `choice`. */
data class PluginOption(
    val key: String,
    val label: String,
    val kind: String,
    val choices: List<PluginChoice>,
    val default: JsonPrimitive,
) {
    /** A valid [value], else the default of the plugin. */
    fun valueOf(value: JsonPrimitive?): JsonPrimitive =
        when {
            value == null -> default
            kind == BOOLEAN -> if (!value.isString && value.booleanOrNull != null) value else default
            value.isString && choices.any { it.value == value.content } -> value
            else -> default
        }

    companion object {
        const val BOOLEAN = "boolean"
        const val CHOICE = "choice"
    }
}

/** One field of a session link (`describe().link`): the key of the ref and its label. */
data class LinkField(
    val key: String,
    val label: String,
)

/** An agent plugin of a device, for example Claude Code. */
data class AgentPlugin(
    val name: String,
    val label: String,
    val options: List<PluginOption> = emptyList(),
    val link: List<LinkField> = emptyList(),
)

/** A session host plugin of a device: tmux or Orca. */
data class HostPlugin(
    val name: String,
    val label: String,
    val link: List<LinkField> = emptyList(),
)

/** What a device offers. [stale] is true when the lists come from another device ("No recent update"). */
data class DeviceOffer(
    val agents: List<AgentPlugin>,
    val hosts: List<HostPlugin>,
    val stale: Boolean,
)

/** The values of the section "Agent session". */
data class AgentSessionDraft(
    /** "Start a session now" (true) or "Do not start a session" (false). */
    val start: Boolean,
    val agent: String,
    val device: String,
    val host: String,
    val options: SessionOptionsDraft,
) {
    /** The assignee of the start: `agent@device`, or null with no device. */
    val assignee: String? get() = if (agent.isEmpty() || device.isEmpty()) null else "$agent@$device"

    /** The start of "Start session", or null with no device. */
    fun sessionStart(): SessionStart? = assignee?.let { SessionStart(it, host.takeIf { h -> h in HOSTS }, options) }

    companion object {
        /** The session hosts that a start can ask for (`session_host` of `task.assigned`). */
        val HOSTS = setOf("tmux", "orca")

        /** The form from the last choices of the project. */
        fun of(choices: SessionChoices): AgentSessionDraft =
            AgentSessionDraft(
                start = choices.start,
                agent = choices.agent.orEmpty(),
                device = choices.device.orEmpty(),
                host = choices.sessionHost.orEmpty(),
                options = choices.sessionOptions,
            )
    }
}

/** The form with each value that is not valid any more replaced, and what the device offers. */
data class ResolvedSession(
    val draft: AgentSessionDraft,
    val offer: DeviceOffer,
    /** The description of the selected agent. */
    val agent: AgentPlugin,
    /** The computers of the project: the Device choices. The phone runs no agent. */
    val devices: List<String>,
)

/** The form after a change of "Runs in" or "Device". [problem] is the cause when Orca went back to tmux. */
data class HostCheck(
    val draft: AgentSessionDraft,
    val problem: String?,
)

object AgentSessionForm {
    private const val DEFAULT_AGENT = "claude"
    private const val DEFAULT_HOST = "tmux"
    private const val ORCA = "orca"

    /** The choices of "Runs in": both hosts for each device (openspec orca-always-in-runs-in). */
    val RUNS_IN = listOf(DEFAULT_HOST to DEFAULT_HOST, ORCA to "Orca")

    /** The devices of a project that can run an agent: no mobile device. */
    fun computers(
        snapshot: WorkspaceSnapshot,
        project: String?,
    ): List<String> {
        val mobile =
            snapshot.devices
                .filter { it.role == "mobile" }
                .map { it.slug }
                .toSet()
        return projectDevices(snapshot.projects.firstOrNull { it.slug == project }).filter { it !in mobile }
    }

    /** The `default_agent` of a project, else `claude`. */
    fun defaultAgent(
        snapshot: WorkspaceSnapshot,
        project: String?,
    ): String =
        (
            snapshot.projects
                .firstOrNull { it.slug == project }
                ?.document
                ?.get("default_agent") as? JsonPrimitive
        )?.contentOrNull ?: DEFAULT_AGENT

    /** The agents and hosts of the `health.yaml` of a device; null for no health or an older awd. */
    fun plugins(health: JsonObject?): Pair<List<AgentPlugin>, List<HostPlugin>>? {
        val agents = health?.get("agents") as? JsonArray ?: return null
        val hosts = health["hosts"] as? JsonArray
        return agents.mapNotNull(::agentOf) to hosts?.mapNotNull(::hostOf).orEmpty()
    }

    /**
     * The agents and hosts of [device]. A device with no health uses the health of the first device
     * of the project that has one. With no health at all, the default agent of the project in tmux.
     */
    fun offer(
        snapshot: WorkspaceSnapshot,
        device: String,
        projectDevices: List<String>,
        defaultAgent: String,
    ): DeviceOffer {
        val fallbackAgent = AgentPlugin(defaultAgent, defaultAgent)
        val fallbackHost = HostPlugin(DEFAULT_HOST, DEFAULT_HOST)
        val own = plugins(snapshot.health[device])
        val source = own ?: projectDevices.firstNotNullOfOrNull { plugins(snapshot.health[it]) }
        if (source == null) return DeviceOffer(listOf(fallbackAgent), listOf(fallbackHost), stale = false)
        val hosts = source.second.filter { it.name in AgentSessionDraft.HOSTS }
        return DeviceOffer(
            agents = source.first.ifEmpty { listOf(fallbackAgent) },
            hosts = hosts.ifEmpty { listOf(fallbackHost) },
            stale = own == null,
        )
    }

    /**
     * Replaces each value that the project or the device does not have: a device that is not a
     * computer of the project (the first one), an agent or a host that the device does not report
     * (the first one), an option of another agent (the default). A blocked "Separate worktree"
     * becomes "Project checkout" ([WorktreeRule]).
     */
    fun resolve(
        snapshot: WorkspaceSnapshot,
        project: String?,
        draft: AgentSessionDraft,
    ): ResolvedSession {
        val devices = computers(snapshot, project)
        val device = if (draft.device in devices) draft.device else devices.firstOrNull().orEmpty()
        val offer = offer(snapshot, device, devices, defaultAgent(snapshot, project))
        val agent = offer.agents.firstOrNull { it.name == draft.agent } ?: offer.agents.first()
        val host = if (offer.hosts.any { it.name == draft.host }) draft.host else offer.hosts.first().name
        val agentOptions =
            if (agent.options.isEmpty()) {
                draft.options.agentOptions
            } else {
                agent.options.associate { it.key to it.valueOf(draft.options.agentOptions[it.key]) }
            }
        val worktree = WorktreeRule.available(snapshot.health[device], project)
        val options = draft.options.copy(agentOptions = agentOptions).fitting(worktree)
        return ResolvedSession(
            draft.copy(device = device, agent = agent.name, host = host, options = options),
            offer,
            agent,
            devices,
        )
    }

    /**
     * The check of a selected Orca (openspec orca-always-in-runs-in): when the health of the device
     * of [draft] has no Orca, [HostCheck.draft] has tmux. The phone knows only the last health.
     */
    fun checkHost(
        snapshot: WorkspaceSnapshot,
        project: String?,
        draft: AgentSessionDraft,
    ): HostCheck {
        val offer = offer(snapshot, draft.device, computers(snapshot, project), defaultAgent(snapshot, project))
        if (draft.host != ORCA || offer.hosts.any { it.name == ORCA }) return HostCheck(draft, null)
        return HostCheck(draft.copy(host = DEFAULT_HOST), "Orca is not available on ${draft.device}.")
    }

    /** The devices of `project.yaml`. */
    fun projectDevices(project: ProjectView?): List<String> =
        (
            project?.document?.get(
                "devices",
            ) as? JsonArray
        )?.mapNotNull { (it as? JsonPrimitive)?.contentOrNull }.orEmpty()

    private fun text(
        o: JsonObject,
        key: String,
    ): String? = (o[key] as? JsonPrimitive)?.takeIf { it.isString }?.content

    private fun links(value: JsonElement?): List<LinkField> =
        (value as? JsonArray)
            ?.mapNotNull { item ->
                val o = item as? JsonObject ?: return@mapNotNull null
                val key = text(o, "key") ?: return@mapNotNull null
                LinkField(key, text(o, "label") ?: key)
            }.orEmpty()

    private fun agentOf(value: JsonElement): AgentPlugin? {
        val o = value as? JsonObject ?: return null
        val name = text(o, "name") ?: return null
        val options =
            (o["options"] as? JsonArray)
                ?.mapNotNull { item ->
                    val option = item as? JsonObject ?: return@mapNotNull null
                    val key = text(option, "key") ?: return@mapNotNull null
                    val default = option["default"] as? JsonPrimitive ?: return@mapNotNull null
                    val choices =
                        (option["choices"] as? JsonArray)
                            ?.mapNotNull { c ->
                                val choice = c as? JsonObject ?: return@mapNotNull null
                                val v = text(choice, "value") ?: return@mapNotNull null
                                PluginChoice(v, text(choice, "label") ?: v)
                            }.orEmpty()
                    PluginOption(key, text(option, "label") ?: key, text(option, "kind").orEmpty(), choices, default)
                }.orEmpty()
        return AgentPlugin(name, text(o, "label") ?: name, options, links(o["link"]))
    }

    private fun hostOf(value: JsonElement): HostPlugin? {
        val o = value as? JsonObject ?: return null
        val name = text(o, "name") ?: return null
        return HostPlugin(name, text(o, "label") ?: name, links(o["link"]))
    }
}

package com.agentworkspace.control

import com.agentworkspace.control.TestWorkspace.Companion.AW7
import com.agentworkspace.control.TestWorkspace.Companion.SESSION
import com.agentworkspace.shared.merge.PauseView
import kotlinx.coroutines.test.runTest
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlin.io.path.appendText
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertIs
import kotlin.test.assertNull
import kotlin.test.assertTrue

/**
 * The agent session on the phone (openspec agent-session-link): "Resume session", the topic resume
 * request, the agents and hosts of the device health, the group "Agent session", the Activity card and
 * the last choices of a project from the phone index.
 */
class AgentSessionActionsTest {
    /** The plugins of the health of a device: Claude Code with Model and Agent teams, tmux and Orca. */
    private val plugins =
        """
        agents:
          - name: claude
            label: Claude Code
            options:
              - key: model
                label: Model
                kind: choice
                choices:
                  - value: opus
                    label: Opus
                  - value: sonnet
                    label: Sonnet
                default: opus
              - key: agent_teams
                label: Agent teams
                kind: boolean
                default: false
            link:
              - key: session_id
                label: Claude session
              - key: name
                label: Name
        hosts:
          - name: tmux
            label: tmux
            link:
              - key: window
                label: tmux window
          - name: orca
            label: Orca
            link:
              - key: worktree
                label: Orca worktree
              - key: terminal
                label: Orca terminal
              - key: orca_session
                label: Orca session

        """.trimIndent()

    private fun ended(reason: String) =
        "{\"v\":1,\"id\":\"01a203a2-0000-7000-8000-00000000c001\"," +
            "\"hlc\":\"2026-11-22T14:21:20.000Z#0000\",\"dev\":\"ubuntu-01\"," +
            "\"type\":\"session.ended\",\"task\":\"$AW7\",\"by\":\"aw@ubuntu-01\"," +
            "\"data\":{\"session\":\"$SESSION\",\"reason\":\"$reason\"}}"

    private val sourceLine =
        "{\"v\":1,\"id\":\"01a203a2-0000-7000-8000-00000000c000\"," +
            "\"hlc\":\"2026-11-22T14:00:00.000Z#0000\",\"dev\":\"macbook-pro\"," +
            "\"type\":\"source.configured\",\"by\":\"human@macbook-pro\",\"data\":{" +
            "\"source\":\"mattermost\",\"kind\":\"mattermost\",\"name\":\"Mattermost\"," +
            "\"server_url\":\"https://chat.example.com\",\"credential\":\"mattermost-alex\"," +
            "\"collector\":\"ubuntu-01\"}}"

    /** The source with the topics `direct` (Direct messages) and `release` (Release). */
    private val topicsSourceLine =
        sourceLine.removeSuffix("}}") +
            ",\"topics\":[{\"id\":\"direct\",\"name\":\"Direct messages\",\"direct\":true,\"session\":{}}," +
            "{\"id\":\"release\",\"name\":\"Release\",\"session\":{}}]}}"

    @Test
    fun resumeWritesAPersonResumeRequestOfTheStoppedSession() =
        runTest {
            TestWorkspace().use { ws ->
                ws.refresh()
                val model = ws.model(backgroundScope)
                model.reload()
                val actions = ws.actions(model)
                // A running session with no pause: nothing to resume.
                assertEquals(ActionResult.Refused("The task has no stopped session."), actions.resumeSession(AW7))
                ws.appendRaw("tasks/$AW7/log/ubuntu-01.jsonl", ended("crashed"))
                ws.refresh()
                val task = model.reload().task(AW7)!!
                val card = assertIs<SessionCard.Stopped>(AgentSessionView.card(task))
                assertEquals("Session stopped on ubuntu-01: the agent exited", card.title)
                assertEquals(SESSION, card.session)
                ws.clock.time += 1_000
                assertIs<ActionResult.Done>(actions.resumeSession(AW7))
                ws.refresh()
                val row = ws.index.thread(AW7, limit = 500).last { it.type == "session.resume_requested" }
                assertTrue(row.applied)
                assertEquals(
                    "human@pixel-9",
                    row.event
                        .getValue("by")
                        .jsonPrimitive.content,
                )
                assertEquals(
                    SESSION,
                    row.event
                        .getValue("data")
                        .jsonObject
                        .getValue("session")
                        .jsonPrimitive.content,
                )
            }
        }

    @Test
    fun theCardOfAPauseThatNeedsThePersonAndOfAUsageLimit() =
        runTest {
            TestWorkspace().use { ws ->
                ws.refresh()
                val task = ws.model(backgroundScope).reload().task(AW7)!!
                val error = PauseView("agent_error", "2026-11-22T14:21:00.000Z", null, "", needsHuman = true)
                val stopped = assertIs<SessionCard.Stopped>(AgentSessionView.card(task.copy(paused = error)))
                assertEquals("Session stopped on ubuntu-01: agent error", stopped.title)
                assertNull(stopped.resetLine)
                assertTrue(AgentSessionView.canResume(task.copy(paused = error)))
                val limit =
                    error.copy(
                        cause = "usage_limit",
                        resumesAt = "2026-11-22T17:00:00.000Z",
                        needsHuman = false,
                    )
                val card = assertIs<SessionCard.Stopped>(AgentSessionView.card(task.copy(paused = limit)))
                assertEquals("The limit resets at 2026-11-22 17:00.", card.resetLine)
                // A task with no session and no assignee: "No agent session"; a done task: no card.
                assertEquals(SessionCard.None, AgentSessionView.card(task.copy(session = null, assignee = null)))
                assertNull(AgentSessionView.card(task.copy(session = null, assignee = null, stage = "done")))
            }
        }

    @Test
    fun theTopicResumeIsAPersonEventOfTheWorkspaceLog() =
        runTest {
            TestWorkspace().use { ws ->
                ws.appendRaw("tasks/log/macbook-pro.jsonl", sourceLine)
                ws.refresh()
                val model = ws.model(backgroundScope)
                val snapshot = model.reload()
                // No inbox sessions in the health of ubuntu-01 yet: no stopped row.
                assertEquals(emptyList(), TopicSessions.stopped(snapshot.sources.single(), snapshot))
                val actions = ws.actions(model)
                assertEquals(
                    ActionResult.Refused("The source is not on this phone."),
                    actions.requestTopicResume("slack", "direct"),
                )
                ws.clock.time += 1_000
                assertIs<ActionResult.Done>(actions.requestTopicResume("mattermost", "direct"))
                assertEquals(listOf("tasks/log/pixel-9.jsonl"), ws.written)
                ws.refresh()
                val row = ws.index.workspaceEvents("inbox.session_requested").single()
                assertTrue(row.applied)
                val data = row.event.getValue("data").jsonObject
                assertEquals("mattermost", data.getValue("source").jsonPrimitive.content)
                assertEquals("direct", data.getValue("topic").jsonPrimitive.content)
                assertEquals("resume", data.getValue("action").jsonPrimitive.content)
                assertTrue(
                    data
                        .getValue("request")
                        .jsonPrimitive.content
                        .isNotEmpty(),
                )
                assertEquals(
                    "human@pixel-9",
                    row.event
                        .getValue("by")
                        .jsonPrimitive.content,
                )
                // The source view keeps the newest request of each topic.
                val requests =
                    model
                        .reload()
                        .sources
                        .single()
                        .getValue("session_requests")
                        .jsonObject
                assertEquals(setOf("direct"), requests.keys)
            }
        }

    @Test
    fun theStoppedTopicSessionsComeFromTheHealthOfTheCollectingDevice() =
        runTest {
            TestWorkspace().use { ws ->
                ws.appendRaw("tasks/log/macbook-pro.jsonl", topicsSourceLine)
                ws.root
                    .resolve("tasks/devices/ubuntu-01/health.yaml")
                    .appendText(
                        "inbox:\n  source: mattermost\n  triage: stopped\n  sessions:\n" +
                            "    - topic: direct\n      state: crashed\n      cause: the agent exited\n" +
                            "    - topic: release\n      state: running\n" +
                            "    - topic: support\n      state: crashed\n" +
                            "    - topic: other\n      state: paused\n",
                    )
                ws.refresh()
                val snapshot = ws.model(backgroundScope).reload()
                val stopped = TopicSessions.stopped(snapshot.sources.single(), snapshot)
                assertEquals(
                    listOf(
                        "Session stopped: Direct messages: the agent exited",
                        // A topic that the source does not name shows its id.
                        "Session stopped: support: the agent exited",
                    ),
                    stopped.map { it.text },
                )
                assertEquals(listOf("direct", "support"), stopped.map { it.topic })
                assertEquals(setOf("mattermost"), stopped.map { it.source }.toSet())
            }
        }

    // Openspec inbox-topic-agent: each topic can run on a device of its own.
    @Test
    fun theStoppedTopicSessionsComeFromTheDeviceOfEachTopic() =
        runTest {
            TestWorkspace().use { ws ->
                ws.appendRaw(
                    "tasks/log/macbook-pro.jsonl",
                    topicsSourceLine.replace(
                        "\"name\":\"Release\",\"session\":{}",
                        "\"name\":\"Release\",\"session\":{\"device\":\"macbook-pro\"}",
                    ),
                )
                val crashed = "inbox:\n  source: mattermost\n  triage: stopped\n  sessions:\n"
                ws.root
                    .resolve("tasks/devices/ubuntu-01/health.yaml")
                    .appendText(crashed + "    - topic: release\n      state: crashed\n      cause: old\n")
                ws.root
                    .resolve("tasks/devices/macbook-pro/health.yaml")
                    .appendText(crashed + "    - topic: release\n      state: crashed\n      cause: new\n")
                ws.refresh()
                val snapshot = ws.model(backgroundScope).reload()
                assertEquals(
                    listOf("Session stopped: Release: new"),
                    TopicSessions.stopped(snapshot.sources.single(), snapshot).map { it.text },
                )
            }
        }

    @Test
    fun theFormUsesTheAgentsAndHostsOfTheSelectedDevice() =
        runTest {
            TestWorkspace().use { ws ->
                // macbook-pro has tmux and Orca; ubuntu-01 has only tmux.
                ws.root.resolve("tasks/devices/macbook-pro/health.yaml").appendText(plugins)
                ws.root
                    .resolve("tasks/devices/ubuntu-01/health.yaml")
                    .appendText(plugins.substringBefore("  - name: orca").trimEnd() + "\n")
                ws.refresh()
                val snapshot = ws.model(backgroundScope).reload()
                // The phone runs no agent: Device lists the computers of the project.
                assertEquals(listOf("ubuntu-01", "macbook-pro"), AgentSessionForm.computers(snapshot, "billing-api"))
                val draft =
                    AgentSessionDraft(true, "claude", "macbook-pro", "orca", SessionOptionsDraft("accept_edits"))
                val mac = AgentSessionForm.resolve(snapshot, "billing-api", draft)
                assertEquals(listOf("tmux", "orca"), mac.offer.hosts.map { it.name })
                assertEquals("orca", mac.draft.host)
                assertEquals("Claude Code", mac.agent.label)
                // The option values of the agent: the defaults of the plugin.
                assertEquals(
                    mapOf("model" to JsonPrimitive("opus"), "agent_teams" to JsonPrimitive(false)),
                    mac.draft.options.agentOptions,
                )
                // ubuntu-01 reports no Orca: Runs in falls back to tmux.
                val ubuntu = AgentSessionForm.resolve(snapshot, "billing-api", draft.copy(device = "ubuntu-01"))
                assertEquals(listOf("tmux"), ubuntu.offer.hosts.map { it.name })
                assertEquals("tmux", ubuntu.draft.host)
                // A device that is not a computer of the project: the first one.
                val phone = AgentSessionForm.resolve(snapshot, "billing-api", draft.copy(device = "pixel-9"))
                assertEquals("ubuntu-01", phone.draft.device)
                assertEquals(SessionStart("claude@ubuntu-01", "tmux", phone.draft.options), phone.draft.sessionStart())
                // A choice that the plugin does not have: its default.
                val bad =
                    draft.copy(
                        options = SessionOptionsDraft(agentOptions = mapOf("model" to JsonPrimitive("gpt"))),
                    )
                assertEquals(
                    JsonPrimitive("opus"),
                    AgentSessionForm
                        .resolve(snapshot, "billing-api", bad)
                        .draft.options.agentOptions["model"],
                )
            }
        }

    // Openspec orca-always-in-runs-in: Runs in always has both hosts, and the phone checks the health.
    @Test
    fun aSelectedOrcaGoesBackToTmuxWhenTheDeviceHasNoOrca() =
        runTest {
            TestWorkspace().use { ws ->
                ws.root.resolve("tasks/devices/macbook-pro/health.yaml").appendText(plugins)
                ws.root
                    .resolve("tasks/devices/ubuntu-01/health.yaml")
                    .appendText(plugins.substringBefore("  - name: orca").trimEnd() + "\n")
                ws.refresh()
                val snapshot = ws.model(backgroundScope).reload()
                assertEquals(listOf("tmux" to "tmux", "orca" to "Orca"), AgentSessionForm.RUNS_IN)
                val orca = AgentSessionDraft(true, "claude", "macbook-pro", "orca", SessionOptionsDraft("skip"))
                assertEquals(HostCheck(orca, null), AgentSessionForm.checkHost(snapshot, "billing-api", orca))
                val ubuntu = orca.copy(device = "ubuntu-01")
                assertEquals(
                    HostCheck(ubuntu.copy(host = "tmux"), "Orca is not available on ubuntu-01."),
                    AgentSessionForm.checkHost(snapshot, "billing-api", ubuntu),
                )
                val tmux = ubuntu.copy(host = "tmux")
                assertEquals(HostCheck(tmux, null), AgentSessionForm.checkHost(snapshot, "billing-api", tmux))
            }
        }

    @Test
    fun aDeviceWithNoPluginsUsesAnotherDeviceOrTheDefault() =
        runTest {
            TestWorkspace().use { ws ->
                ws.refresh()
                // No device reports agents (an older awd): the default agent of the project in tmux.
                val none =
                    AgentSessionForm.offer(
                        ws.model(backgroundScope).reload(),
                        "ubuntu-01",
                        listOf("ubuntu-01"),
                        "claude",
                    )
                assertEquals(
                    DeviceOffer(listOf(AgentPlugin("claude", "claude")), listOf(HostPlugin("tmux", "tmux")), false),
                    none,
                )
                ws.root.resolve("tasks/devices/macbook-pro/health.yaml").appendText(plugins)
                ws.refresh()
                val snapshot = ws.model(backgroundScope).reload()
                val offer = AgentSessionForm.offer(snapshot, "ubuntu-01", listOf("ubuntu-01", "macbook-pro"), "claude")
                assertTrue(offer.stale)
                assertEquals(listOf("tmux", "orca"), offer.hosts.map { it.name })
            }
        }

    @Test
    fun theGroupShowsTheLinkRowsWithTheLabelsOfThePlugins() =
        runTest {
            TestWorkspace().use { ws ->
                ws.root.resolve("tasks/devices/ubuntu-01/health.yaml").appendText(plugins)
                ws.refresh()
                val snapshot = ws.model(backgroundScope).reload()
                val aw7 = snapshot.task(AW7)!!
                val session =
                    aw7.session!!.copy(
                        host = "orca",
                        agentRef = mapOf("session_id" to SESSION, "name" to "aw-AW-7"),
                        hostRef =
                            mapOf(
                                "worktree" to "wt-1",
                                "terminal" to "term-1",
                                "orca_session" to "os-1",
                                "pane" to "1:2",
                            ),
                    )
                val rows = AgentSessionView.rows(aw7.copy(session = session), snapshot)
                assertEquals(
                    listOf(
                        "State" to "Running",
                        "Agent" to "Claude Code",
                        "Device" to "ubuntu-01",
                        "Runs in" to "Orca",
                        "Orca worktree" to "wt-1",
                        "Orca terminal" to "term-1",
                        "Orca session" to "os-1",
                        "pane" to "1:2",
                        "Claude session" to SESSION,
                        "Name" to "aw-AW-7",
                    ),
                    rows.take(10).map { it.label to it.value },
                )
                assertEquals(listOf("Works in", "Permissions", "Model", "Agent teams"), rows.drop(10).map { it.label })
                assertEquals("Off", rows.last().value)
                assertEquals(
                    listOf(SessionRow("State", "No session")),
                    AgentSessionView.rows(aw7.copy(session = null), snapshot),
                )
                val crashed = aw7.copy(session = session.copy(state = "ended", reason = "crashed"))
                assertEquals("Stopped: the agent exited", AgentSessionView.state(crashed))
            }
        }

    @Test
    fun theLastChoicesComeFromThePersonEventsOfTheIndex() =
        runTest {
            TestWorkspace().use { ws ->
                ws.root.resolve("tasks/devices/macbook-pro/health.yaml").appendText(plugins)
                ws.refresh()
                val model = ws.model(backgroundScope)
                model.reload()
                val actions = ws.actions(model)
                val options =
                    SessionOptionsDraft(
                        "accept_edits",
                        agentOptions =
                            mapOf("model" to JsonPrimitive("sonnet")),
                    )
                ws.clock.time += 1_000
                val draft =
                    NewTaskDraft(
                        project = "billing-api",
                        firstMessage = "Add a CSV export",
                        assignee = "claude@macbook-pro",
                        sessionHost = "orca",
                        sessionOptions = options,
                        testServer = "billing-k3d",
                    )
                assertIs<ActionResult.Done>(actions.createTask(draft))
                ws.refresh()
                model.reload()
                val choices = model.sessionChoices("billing-api")
                assertEquals(true, choices.start)
                assertEquals("macbook-pro", choices.device)
                assertEquals("orca", choices.sessionHost)
                assertEquals("accept_edits", choices.sessionOptions.permissionMode)
                assertEquals(JsonPrimitive("sonnet"), choices.sessionOptions.agentOptions["model"])
                assertEquals("billing-k3d", choices.testServer)
                // "Do not start a session" in a newer task: start is false, the agent fields stay.
                ws.clock.time += 1_000
                assertIs<ActionResult.Done>(actions.createTask(NewTaskDraft("billing-api", "Notes")))
                ws.refresh()
                model.reload()
                val next = model.sessionChoices("billing-api")
                assertEquals(false, next.start)
                assertEquals("orca", next.sessionHost)
                assertNull(next.testServer)
            }
        }
}

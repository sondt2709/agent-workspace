package com.agentworkspace.control

import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.boolean
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import java.nio.file.Files
import java.nio.file.Path
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertTrue

/**
 * The last session choices of a project (openspec agent-session-link, agent-session-control "Last
 * session choices of a project"): each case of `contracts/fixtures/session-choices/cases.json`, the
 * same cases as `lastSessionChoices` of `shared/client`.
 */
class LastSessionChoicesTest {
    private val fixture: JsonObject by lazy {
        val dir = Path.of(requireNotNull(System.getProperty("aw.schema.dir")))
        Json.parseToJsonElement(Files.readString(dir.resolve("fixtures/session-choices/cases.json"))).jsonObject
    }

    private fun strings(value: JsonElement?) = value?.jsonArray?.map { it.jsonPrimitive.content }.orEmpty()

    private fun text(value: JsonElement?) = (value as? JsonPrimitive)?.takeIf { it !is JsonNull }?.contentOrNull

    private fun input(json: JsonObject): SessionChoicesInput {
        val project = json.getValue("project").jsonObject
        return SessionChoicesInput(
            projectDevices = strings(project["devices"]),
            devices =
                json.getValue("devices").jsonObject.mapValues { (_, health) ->
                    DevicePluginNames(strings(health.jsonObject["agents"]), strings(health.jsonObject["hosts"]))
                },
            testServers = strings(json["test_servers"]),
            credentials = strings(json["credentials"]),
            events =
                json.getValue("events").jsonArray.map {
                    val e = it.jsonObject
                    SessionChoiceEvent(
                        type = e.getValue("type").jsonPrimitive.content,
                        hlc = e.getValue("hlc").jsonPrimitive.content,
                        dev = e.getValue("dev").jsonPrimitive.content,
                        by = e.getValue("by").jsonPrimitive.content,
                        data = e.getValue("data").jsonObject,
                    )
                },
        )
    }

    private fun expected(json: JsonObject): SessionChoices {
        val o = json.getValue("session_options").jsonObject
        return SessionChoices(
            start = json.getValue("start").jsonPrimitive.boolean,
            agent = text(json["agent"]),
            device = text(json["device"]),
            sessionHost = text(json["session_host"]),
            sessionOptions =
                SessionOptionsDraft(
                    permissionMode = text(o["permission_mode"]),
                    workIn = o.getValue("work_in").jsonPrimitive.content,
                    folder = text(o["folder"]).orEmpty(),
                    switchBranch = o.getValue("switch_branch").jsonPrimitive.boolean,
                    agentOptions = o.getValue("agent_options").jsonObject.mapValues { it.value.jsonPrimitive },
                ),
            testServer = text(json["test_server"]),
            credentials = strings(json["credentials"]),
        )
    }

    @Test
    fun eachCaseOfTheContract() {
        val cases = fixture.getValue("cases").jsonArray.map { it.jsonObject }
        assertTrue(cases.size >= 10, "the fixture has its cases")
        for (case in cases) {
            val name = case.getValue("name").jsonPrimitive.content
            assertEquals(
                expected(case.getValue("expected").jsonObject),
                LastSessionChoices.of(input(case.getValue("input").jsonObject)),
                name,
            )
        }
    }
}

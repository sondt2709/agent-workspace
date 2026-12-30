package com.agentworkspace.control

import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import java.nio.file.Files
import java.nio.file.Path
import java.time.Instant
import java.time.ZoneId
import kotlin.test.Test
import kotlin.test.assertEquals

/** The time and the plain text of a card (openspec inbox-mark-read): the fixtures of the desktop. */
class CardTextsTest {
    private fun fixture(name: String): JsonObject {
        val dir = Path.of(requireNotNull(System.getProperty("aw.schema.dir")))
        return Json.parseToJsonElement(Files.readString(dir.resolve("fixtures/inbox/$name.json"))).jsonObject
    }

    private fun JsonObject.text(key: String): String = getValue(key).jsonPrimitive.content

    @Test
    fun eachTimeOfTheSharedFixture() {
        val fixture = fixture("times")
        for (case in (fixture.getValue("cases").jsonArray + fixture.getValue("days").jsonArray).map { it.jsonObject }) {
            val now = Instant.parse(if ("now" in case) case.text("now") else fixture.text("now")).toEpochMilli()
            val time = CardTexts.time(case.text("at"), now, ZoneId.of(case.text("zone")))
            assertEquals(case.text("text"), time, case.text("name"))
        }
    }

    @Test
    fun eachPlainTextOfTheSharedFixture() {
        for (case in fixture("plain-text").getValue("cases").jsonArray.map { it.jsonObject }) {
            assertEquals(case.text("plain"), CardTexts.plain(case.text("text")), case.text("name"))
        }
    }
}

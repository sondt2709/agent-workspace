package com.agentworkspace.control

import java.time.Instant
import java.time.ZoneId
import java.time.temporal.ChronoUnit

/**
 * The time and the plain text of an Inbox card (openspec inbox-mark-read), the rules of shared/client
 * inbox.ts, tested with `contracts/fixtures/inbox/times.json` and `plain-text.json`.
 */
object CardTexts {
    // Fixed names: the names of the platform depend on its version.
    private val MONTHS = "Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split(" ")

    /** "Today 10:41", "Yesterday 10:41", "28 Dec 10:41", or "28 Dec 2025 10:41" for another year. */
    fun time(
        iso: String,
        now: Long,
        zone: ZoneId = ZoneId.systemDefault(),
    ): String {
        val at = Instant.parse(iso).atZone(zone)
        val today = Instant.ofEpochMilli(now).atZone(zone).toLocalDate()
        val clock = "${two(at.hour)}:${two(at.minute)}"
        val year = if (at.year == today.year) "" else " ${at.year}"
        return when (ChronoUnit.DAYS.between(at.toLocalDate(), today)) {
            0L -> "Today $clock"
            1L -> "Yesterday $clock"
            else -> "${at.dayOfMonth} ${MONTHS[at.monthValue - 1]}$year $clock"
        }
    }

    private fun two(value: Int): String = value.toString().padStart(2, '0')

    /** The marks of each step, in order. A step keeps the text of its first group. */
    private val MARKS =
        listOf(
            // The marks at the start of a line: a heading and a quote.
            Regex("^ {0,3}(?:>[ \\t]?|#{1,6}[ \\t]+)+", RegexOption.MULTILINE),
            // An image or a link; the address can have one pair of brackets and a title.
            Regex("!?\\[([^\\[\\]]*)]\\((?:[^()\\n]|\\([^()\\n]*\\))*\\)"),
            // A link that the source cut in its address.
            Regex("!?\\[([^\\[\\]]*)]\\([^)\\n]*\\z"),
            Regex("<(https?://[^\\s<>]+)>"),
            // Bold, italic and strikethrough: only around a word, so 2 * 3 and snake_case stay.
            Regex("(?<![\\p{L}\\p{N}_])__(?=\\S)(.+?)(?<=\\S)__(?![\\p{L}\\p{N}_])"),
            Regex("\\*\\*(?=\\S)(.+?)(?<=\\S)\\*\\*(?!\\*)"),
            Regex("(?<![\\p{L}\\p{N}_])_(?=\\S)([^_\\n]+?)(?<=\\S)_(?![\\p{L}\\p{N}_])"),
            Regex("(?<![\\p{L}\\p{N}*])\\*(?=[^\\s*])([^*\\n]*?[^\\s*])\\*(?![\\p{L}\\p{N}*])"),
            Regex("~~(?=\\S)(.+?)(?<=\\S)~~"),
        )
    private val ESCAPED = Regex("\\\\([!-/:-@\\[-`{-~])")
    private val CODE = Regex("(`+)(?!`)(.+?)(?<!`)\\1(?!`)")

    /**
     * A title or a quoted message with no Markdown marks. Each other character stays. It is no parser:
     * a parser does not know a link that the source cut.
     */
    fun plain(text: String): String {
        // The code and the escaped characters keep their characters: they wait in `kept`.
        val kept = mutableListOf<String>()
        val keep = { value: String ->
            kept += value
            slot(kept.lastIndex)
        }
        var result = ESCAPED.replace(text) { keep(it.groupValues[1]) }
        result = CODE.replace(result) { keep(it.groupValues[2].trim()) }
        for (mark in MARKS) result = mark.replace(result) { it.groupValues.getOrElse(1) { "" } }
        // A code part can have an escaped character in it, so the parts come back from the last one.
        for (i in kept.indices.reversed()) result = result.replace(slot(i), kept[i])
        return result
    }

    private fun slot(index: Int): String = "\uE000$index\uE001"
}

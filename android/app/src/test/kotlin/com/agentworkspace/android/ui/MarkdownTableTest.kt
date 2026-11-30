package com.agentworkspace.android.ui

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.text.selection.SelectionContainer
import androidx.compose.material3.Surface
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.test.junit4.v2.createComposeRule
import androidx.compose.ui.test.onAllNodesWithTag
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.onRoot
import androidx.compose.ui.test.performScrollTo
import androidx.compose.ui.text.TextLayoutResult
import androidx.compose.ui.unit.dp
import com.github.takahirom.roborazzi.captureRoboImage
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

/**
 * A Markdown table on the phone (openspec fix-mobile-md-table): each column has the width of its
 * widest cell, and a long cell wraps with no "…", in each place of the app that shows Markdown.
 */
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [35], qualifiers = "w412dp-h900dp-xxhdpi")
class MarkdownTableTest {
    @get:Rule
    val compose = createComposeRule()

    private val note = "ScrollBackTest fails because the row grows after the first frame of the list"
    private val table =
        """
        || # | Item | Note |
        ||---|------|------|
        || 1 | Lint | ok |
        || 2 | Tests | $note |
        """.trimMargin()

    @Test
    fun markdownText() = check { MarkdownText(table) }

    @Test
    fun activityMessage() = check { ClampedText(table, "activity-message") }

    @Test
    fun gateTextAndProposalCard() = check { GateText(table, "gate-text", textSize = 18.dp) }

    @Test
    fun fullScreenProposalAndVersion() =
        check { SelectionContainer { Column { MarkdownText(table, textSize = 18.dp) } } }

    @Test
    fun screenshot() {
        // A short table, then a wide table that scrolls horizontally.
        val wide = "| Long | Columns | Scroll | Sideways |\n|---|---|---|---|\n| $note | $note | $note | $note |"
        val text = "Results of the check:\n\n$table\n\n$wide"
        compose.setContent { AwTheme { Surface { Box(Modifier.padding(16.dp)) { MarkdownText(text) } } } }
        compose.waitForIdle()
        compose.onRoot().captureRoboImage("src/test/screenshots/markdown-table.png")
    }

    @Test
    fun aTableThatComesBackHasItsFullHeightInItsFirstFrame() {
        var shown by mutableStateOf(true)
        compose.setContent { AwTheme { Surface { if (shown) Box(Modifier.testTag("table")) { MarkdownText(table) } } } }
        compose.waitForIdle()
        val height =
            compose
                .onNodeWithTag("table")
                .fetchSemanticsNode()
                .size.height

        // The row leaves the screen, then comes back: its first frame has the full height.
        shown = false
        compose.waitForIdle()
        compose.mainClock.autoAdvance = false
        compose.runOnUiThread { shown = true }
        compose.mainClock.advanceTimeUntil(FRAMES_MS) {
            compose.onAllNodesWithTag("table").fetchSemanticsNodes().isNotEmpty()
        }
        assertEquals(
            height,
            compose
                .onNodeWithTag("table")
                .fetchSemanticsNode()
                .size.height,
        )
    }

    @Test
    fun aWideTableScrollsHorizontally() {
        val wide = "| A | B | C | Last |\n|---|---|---|---|\n| $note | $note | $note | end |"
        compose.setContent { AwTheme { Surface { MarkdownText(wide) } } }
        compose.waitForIdle()
        val width =
            compose
                .onRoot()
                .fetchSemanticsNode()
                .size.width
        assertTrue("the last column starts off the screen", left("Last") > width)

        compose.onNodeWithText("Last", substring = true, useUnmergedTree = true).performScrollTo()
        compose.waitForIdle()
        assertTrue("the last column is on the screen after the scroll", left("Last") < width)
    }

    @Test
    fun aColumnHasTheWidthOfItsWidestCellFromMinToMax() {
        // 2 columns, 3 rows: the cells need 10 and 100, 30 and 500, 20 and 200 px on one line.
        val widths = TableColumns.widths(listOf(10, 100, 30, 500, 20, 200), columns = 2, min = 48, max = 240)
        assertEquals(listOf(48, 240), widths)
        assertEquals(listOf(60, 120), TableColumns.widths(listOf(60, 120), columns = 2, min = 48, max = 240))
    }

    private fun check(place: @Composable () -> Unit) {
        compose.setContent { AwTheme { Surface { place() } } }
        compose.waitForIdle()

        // The "#" column is as wide as "#", not as wide as the "Note" column.
        val hash = left("#")
        val item = left("Item")
        val noteLeft = left("Note")
        val hashColumn = item - hash
        val itemColumn = noteLeft - item
        assertTrue("the # column is $hashColumn px wide", hashColumn < MAX_SHORT_COLUMN_DP * density())
        assertTrue(
            "the # column ($hashColumn px) is narrower than the Item column ($itemColumn px)",
            hashColumn < itemColumn,
        )

        // The long cell shows all of its text on more lines, with no "…".
        val layout = layout(note)
        assertFalse("the long cell ends with …", layout.hasVisualOverflow)
        assertTrue("the long cell has ${layout.lineCount} line", layout.lineCount >= 2)
    }

    private fun density() = compose.density.density

    // A cell text ends with a space (the renderer adds it), so the tests look for a part of it.
    private fun left(text: String) =
        compose
            .onNodeWithText(text, substring = true, useUnmergedTree = true)
            .fetchSemanticsNode()
            .positionInRoot.x

    private fun layout(text: String): TextLayoutResult {
        val node = compose.onNodeWithText(text, substring = true, useUnmergedTree = true).fetchSemanticsNode()
        val results = mutableListOf<TextLayoutResult>()
        node.config[SemanticsActions.GetTextLayoutResult].action?.invoke(results)
        return results.single()
    }

    private companion object {
        /** A column with "#" and "1" is much narrower than the 160 dp of the library. */
        const val MAX_SHORT_COLUMN_DP = 60
        const val FRAMES_MS = 2_000L
    }
}

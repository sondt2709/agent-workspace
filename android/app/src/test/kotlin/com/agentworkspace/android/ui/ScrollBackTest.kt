package com.agentworkspace.android.ui

import androidx.compose.foundation.layout.Box
import androidx.compose.material3.Surface
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.getUnclippedBoundsInRoot
import androidx.compose.ui.test.junit4.v2.createComposeRule
import androidx.compose.ui.test.onAllNodesWithTag
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.unit.height
import com.agentworkspace.control.ActivityRow
import com.agentworkspace.control.ArtifactRow
import com.agentworkspace.control.ArtifactState
import com.agentworkspace.control.Attachment
import com.agentworkspace.control.Author
import com.agentworkspace.control.RowStyle
import com.agentworkspace.control.ThreadItem
import com.agentworkspace.control.ThreadKind
import kotlinx.coroutines.delay
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

/**
 * A row that scrolls back keeps its height (openspec phone-desktop-parity): a LazyColumn disposes a
 * row off the screen, and a long gate text that comes back must show "Show more" in its first frame.
 * A second layout pass adds the button later, and the list jumps while the person scrolls up.
 */
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [35], qualifiers = "w412dp-h900dp-xxhdpi")
class ScrollBackTest {
    @get:Rule
    val compose = createComposeRule()

    private companion object {
        const val FRAMES_MS = 2_000L
        const val TASK = "01a20390-0000-7000-8000-00000000a0a0"
    }

    /** An image source whose bitmaps arrive late, as a decode off the main thread. */
    private class SlowImages(
        val state: ArtifactState,
    ) : ImageSource {
        override suspend fun row(
            owner: String,
            image: Attachment,
        ) = ArtifactRow(owner, image.path, image.name, image.size, state)

        override suspend fun bitmap(
            row: ArtifactRow,
            maxPx: Int,
        ): ImageBitmap {
            delay(FRAMES_MS / 2)
            return ImageBitmap(maxPx, maxPx / 2)
        }

        override fun download(row: ArtifactRow) = true
    }

    private fun imageRow(): ActivityRow {
        val images =
            listOf("screen.png", "photo.jpg").map {
                Attachment(
                    "artifacts/macbook-pro/$it",
                    1200,
                    "a".repeat(64),
                    if (it.endsWith("png")) "image/png" else "image/jpeg",
                )
            }
        val item =
            ThreadItem(
                id = "01a20390-0000-7000-8000-000000000001",
                type = "message.sent",
                hlc = "2026-11-22T14:21:00.000Z#0000",
                device = "macbook-pro",
                who = "human@macbook-pro",
                kind = ThreadKind.SENT,
                text = "Fix this layout",
                attachments = images,
            )
        return ActivityRow(item, RowStyle.MESSAGE, Author.PERSON, text = item.text)
    }

    /**
     * A message with images that comes back has its full height in its first frame (openspec
     * image-attachments): each image has a box of 96 dp, so a late bitmap or "Download" changes no height.
     */
    private fun keepsItsHeight(state: ArtifactState) {
        var shown by mutableStateOf(true)
        compose.setContent {
            AwTheme {
                CompositionLocalProvider(LocalImageSource provides SlowImages(state)) {
                    Surface {
                        if (shown) {
                            Box(Modifier.testTag("row")) {
                                MessageRowView(imageRow(), null, { _, _, _, _ -> }, owner = TASK)
                            }
                        }
                    }
                }
            }
        }
        compose.mainClock.advanceTimeBy(FRAMES_MS)
        compose.waitForIdle()
        val height = compose.onNodeWithTag("row").getUnclippedBoundsInRoot().height
        assertTrue("the row has the thumbnails: $height", height >= ThumbSize)

        // The row leaves the screen, then comes back: its first frame has the same height.
        shown = false
        compose.waitForIdle()
        compose.mainClock.autoAdvance = false
        compose.runOnUiThread { shown = true }
        // Frame by frame until the row is back: it has its height in that frame, before the bitmap.
        compose.mainClock.advanceTimeUntil(FRAMES_MS) {
            compose.onAllNodesWithTag("row").fetchSemanticsNodes().isNotEmpty()
        }
        assertEquals(height, compose.onNodeWithTag("row").getUnclippedBoundsInRoot().height)
        compose.mainClock.advanceTimeBy(FRAMES_MS)
        assertEquals(height, compose.onNodeWithTag("row").getUnclippedBoundsInRoot().height)
    }

    @Test
    fun aMessageWithLocalImagesThatComesBackKeepsItsHeight() = keepsItsHeight(ArtifactState.LOCAL)

    @Test
    fun aMessageWithRemoteImagesThatComesBackKeepsItsHeight() = keepsItsHeight(ArtifactState.REMOTE)

    @Test
    fun aGateTextThatComesBackHasShowMoreInItsFirstFrame() {
        val text = (1..40).joinToString("\n\n") { "Line $it of the plan." }
        var shown by mutableStateOf(true)
        compose.setContent {
            AwTheme { Surface { if (shown) GateText(text, "scroll-back-test") } }
        }
        compose.waitForIdle()
        compose.onNodeWithText("Show more").assertIsDisplayed()

        // The row leaves the screen, then comes back: one frame only, no second layout pass.
        shown = false
        compose.waitForIdle()
        compose.onNodeWithText("Show more").assertDoesNotExist()
        compose.mainClock.autoAdvance = false
        compose.runOnUiThread { shown = true }
        // Frame by frame until the text is back; "Show more" must be in that same frame.
        compose.mainClock.advanceTimeUntil(FRAMES_MS) {
            compose.onAllNodesWithText("Line 1 of the plan.", substring = true).fetchSemanticsNodes().isNotEmpty()
        }
        compose.onNodeWithText("Show more").assertExists()
    }
}

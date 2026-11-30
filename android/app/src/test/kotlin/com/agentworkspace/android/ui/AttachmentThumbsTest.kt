package com.agentworkspace.android.ui

import androidx.compose.material3.Surface
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.test.assertHasClickAction
import androidx.compose.ui.test.junit4.v2.createComposeRule
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.performClick
import com.agentworkspace.control.ArtifactRow
import com.agentworkspace.control.ArtifactState
import com.agentworkspace.control.Attachment
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

/**
 * The thumbnails of a message (openspec image-attachments). Found on the emulator: a thumbnail from
 * the cache (the task opened again) had no click, and a tap did not open the viewer.
 */
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [35], qualifiers = "w412dp-h900dp-xxhdpi")
class AttachmentThumbsTest {
    @get:Rule
    val compose = createComposeRule()

    private val image = Attachment("artifacts/pixel-9/screen.png", 1200, "a".repeat(64), "image/png")

    /** A local image whose thumbnail is in the cache at the first frame. */
    private object CachedImages : ImageSource {
        override suspend fun row(
            owner: String,
            image: Attachment,
        ) = ArtifactRow(owner, image.path, image.name, image.size, ArtifactState.LOCAL)

        override suspend fun bitmap(
            row: ArtifactRow,
            maxPx: Int,
        ) = ImageBitmap(maxPx, maxPx / 2)

        override fun cached(
            owner: String,
            image: Attachment,
        ) = ImageBitmap(THUMB, THUMB / 2)

        override fun download(row: ArtifactRow) = true

        const val THUMB = 192
    }

    @Test
    fun aCachedThumbnailOpensTheViewer() {
        compose.setContent {
            AwTheme {
                CompositionLocalProvider(LocalImageSource provides CachedImages) {
                    Surface { AttachmentThumbs("01a20390-0000-7000-8000-00000000a0a0", listOf(image)) }
                }
            }
        }
        compose.waitForIdle()
        compose.onNodeWithContentDescription("screen.png").assertHasClickAction().performClick()
        compose.waitForIdle()
        compose.onNodeWithContentDescription("Close").assertExists()
    }
}

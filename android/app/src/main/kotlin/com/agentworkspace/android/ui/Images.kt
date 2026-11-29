package com.agentworkspace.android.ui

import android.net.Uri
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.InputChip
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.produceState
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import com.agentworkspace.android.ImageReader
import com.agentworkspace.android.R
import com.agentworkspace.control.ArtifactRow
import com.agentworkspace.control.ArtifactState
import com.agentworkspace.control.Attachment
import com.agentworkspace.control.AttachmentRules
import com.agentworkspace.control.ImageInput
import kotlinx.coroutines.delay

// The images of a message (openspec image-attachments, design decision D7): the "Attach" button with
// the photo picker, the chips of the chosen images, the thumbnails of the thread and the Inbox chat,
// and the full-screen viewer.

/** An image that the person chose: the bytes for the send and the thumbnail of its chip. */
class PickedImage(
    val input: ImageInput,
    val thumb: ImageBitmap?,
)

/** The chosen images of one box. The view model keeps it, so a rotation keeps the images. */
class AttachmentDraft {
    val images = mutableStateListOf<PickedImage>()

    /** The picked images that the app still reads or makes smaller. */
    var pending by mutableIntStateOf(0)

    val inputs: List<ImageInput> get() = images.map { it.input }

    fun clear() = images.clear()
}

/** The images of a box and what the box does with a pick: the view model reads the files. */
class ImageBox(
    val draft: AttachmentDraft,
    val onPick: (List<Uri>) -> Unit,
    /** Shows a refusal, for example "At most 5 images". */
    val onMessage: (String) -> Unit,
)

/** What the thumbnails need: the state of an image on the phone, its bitmap and Download. */
interface ImageSource {
    /** The row of an image of [owner] (a task id or `inbox`), or null with no workspace. */
    suspend fun row(
        owner: String,
        image: Attachment,
    ): ArtifactRow?

    /** The bitmap of a local image with a long side of about [maxPx] px, or null. */
    suspend fun bitmap(
        row: ArtifactRow,
        maxPx: Int,
    ): ImageBitmap?

    /** The thumbnail that the app decoded before, so a row that comes back has it in its first frame. */
    fun cached(
        owner: String,
        image: Attachment,
    ): ImageBitmap? = null

    /** Download: false when the phone refused it (mobile data). */
    fun download(row: ArtifactRow): Boolean
}

/** The images of a screen with no workspace: each image is remote. */
private object NoImages : ImageSource {
    override suspend fun row(
        owner: String,
        image: Attachment,
    ): ArtifactRow? = null

    override suspend fun bitmap(
        row: ArtifactRow,
        maxPx: Int,
    ): ImageBitmap? = null

    override fun download(row: ArtifactRow): Boolean = false
}

val LocalImageSource = staticCompositionLocalOf<ImageSource> { NoImages }

/** The long side of a thumbnail: 96 dp (spec "Thumbnails and the image viewer"). */
val ThumbSize = 96.dp

/** The long side of the image of the viewer in px. */
const val VIEWER_PX = 2048

/** The wait between 2 reads of the state of an image that downloads. */
private const val IMAGE_POLL_MS = 3_000L

/**
 * "Attach": an icon button of 36 dp that opens the Android photo picker for at most 5 images (no
 * permission). With 5 images in the box, it shows "At most 5 images".
 */
@Composable
fun AttachButton(
    box: ImageBox,
    enabled: Boolean = true,
) {
    val launcher =
        rememberLauncherForActivityResult(
            ActivityResultContracts.PickMultipleVisualMedia(AttachmentRules.MAX_ATTACHMENTS),
        ) {
            if (it.isNotEmpty()) box.onPick(it)
        }
    TextButton(
        enabled = enabled,
        onClick = {
            if (box.draft.images.size + box.draft.pending >= AttachmentRules.MAX_ATTACHMENTS) {
                box.onMessage(AttachmentRules.TOO_MANY)
            } else {
                launcher.launch(PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly))
            }
        },
    ) {
        // 20 dp: the button stays 36 dp high with the padding of a text button.
        Icon(painterResource(R.drawable.ic_attach), contentDescription = "Attach", modifier = Modifier.size(20.dp))
    }
}

/** The chosen images of a box: a chip with the thumbnail and the name each; a tap removes it. */
@Composable
fun AttachmentChips(
    draft: AttachmentDraft,
    modifier: Modifier = Modifier,
) {
    if (draft.images.isEmpty()) return
    FlowRow(
        modifier,
        horizontalArrangement = Arrangement.spacedBy(8.dp),
        verticalArrangement = Arrangement.spacedBy(4.dp),
    ) {
        for (image in draft.images.toList()) {
            InputChip(
                selected = false,
                onClick = { draft.images.remove(image) },
                label = {
                    Text(
                        image.input.name,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                        modifier = Modifier.widthIn(max = CHIP_NAME),
                    )
                },
                avatar =
                    image.thumb?.let { thumb ->
                        {
                            Image(
                                thumb,
                                contentDescription = null,
                                contentScale = ContentScale.Crop,
                                modifier = Modifier.size(24.dp).clip(RoundedCornerShape(4.dp)),
                            )
                        }
                    },
                trailingIcon = {
                    Icon(painterResource(R.drawable.ic_close), contentDescription = "Remove", Modifier.size(18.dp))
                },
            )
        }
    }
}

/**
 * The images of a message in the thread or the Inbox chat. Each has a box of 96 × 96 dp, so the row
 * keeps its height while an image loads or downloads. A local image shows with its aspect ratio and
 * opens the viewer; an image of another device shows a placeholder with "Download".
 */
@Composable
fun AttachmentThumbs(
    owner: String,
    images: List<Attachment>,
    modifier: Modifier = Modifier,
) {
    if (images.isEmpty()) return
    var open by remember { mutableStateOf<ArtifactRow?>(null) }
    FlowRow(
        modifier,
        horizontalArrangement = Arrangement.spacedBy(8.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        for (image in images) {
            androidx.compose.runtime.key(image.path) { Thumb(owner, image) { open = it } }
        }
    }
    open?.let { ImageViewer(it) { open = null } }
}

@Composable
private fun Thumb(
    owner: String,
    image: Attachment,
    onOpen: (ArtifactRow) -> Unit,
) {
    val source = LocalImageSource.current
    var bitmap by remember(owner, image.path) { mutableStateOf(source.cached(owner, image)) }
    var row by remember(owner, image.path) { mutableStateOf<ArtifactRow?>(null) }
    // A tap on Download reads the state again until the file is on the phone.
    var asked by remember(owner, image.path) { mutableIntStateOf(0) }
    LaunchedEffect(owner, image.path, asked) {
        // The row is read at least once, also with a cached bitmap: the tap of a thumbnail needs it.
        // Then the state is read again while the image downloads; a local image gets its bitmap once.
        var waiting = true
        while (waiting) {
            val now = source.row(owner, image)
            row = now
            if (now?.state == ArtifactState.LOCAL && bitmap == null) bitmap = source.bitmap(now, ImageReader.THUMB_PX)
            waiting =
                now != null && now.state != ArtifactState.LOCAL && (now.state == ArtifactState.REQUESTED || asked > 0)
            if (waiting) delay(IMAGE_POLL_MS)
        }
    }
    val shape = RoundedCornerShape(6.dp)
    val shown = bitmap
    val current = row
    Box(
        Modifier
            .size(ThumbSize)
            .clip(shape)
            .background(MaterialTheme.colorScheme.surfaceVariant)
            .then(
                when {
                    shown != null && current != null -> {
                        Modifier.clickable(role = Role.Image, onClickLabel = "Open") { onOpen(current) }
                    }

                    current != null && current.state == ArtifactState.REMOTE -> {
                        Modifier.clickable(role = Role.Button) {
                            if (source.download(current)) {
                                row = current.copy(state = ArtifactState.REQUESTED)
                                asked++
                            }
                        }
                    }

                    else -> {
                        Modifier
                    }
                },
            ),
        contentAlignment = Alignment.Center,
    ) {
        when {
            shown != null -> {
                Image(
                    shown,
                    contentDescription = image.name,
                    contentScale = ContentScale.Fit,
                    modifier = Modifier.fillMaxSize(),
                )
            }

            current?.state == ArtifactState.REQUESTED -> {
                ThumbText("Downloading…")
            }

            current?.state == ArtifactState.REMOTE -> {
                ThumbText("Download", MaterialTheme.colorScheme.primary)
            }

            else -> {
                ThumbText(image.name)
            }
        }
    }
}

@Composable
private fun ThumbText(
    text: String,
    color: Color = muted(),
) = Text(
    text,
    style = MaterialTheme.typography.labelMedium,
    color = color,
    textAlign = TextAlign.Center,
    maxLines = 2,
    overflow = TextOverflow.Ellipsis,
    modifier = Modifier.padding(6.dp),
)

/** The full-screen viewer of a local image: Back or "Close" closes it. */
@Composable
fun ImageViewer(
    row: ArtifactRow,
    onClose: () -> Unit,
) {
    val source = LocalImageSource.current
    val bitmap by produceState<ImageBitmap?>(null, row) { value = source.bitmap(row, VIEWER_PX) }
    Dialog(onDismissRequest = onClose, properties = DialogProperties(usePlatformDefaultWidth = false)) {
        Box(Modifier.fillMaxSize().background(Color.Black)) {
            bitmap?.let {
                Image(
                    it,
                    contentDescription = row.name,
                    contentScale = ContentScale.Fit,
                    modifier = Modifier.fillMaxSize(),
                )
            }
            IconButton(onClick = onClose, modifier = Modifier.align(Alignment.TopEnd).padding(8.dp)) {
                Icon(painterResource(R.drawable.ic_close), contentDescription = "Close", tint = Color.White)
            }
        }
    }
}

/** The widest name in a chip. */
private val CHIP_NAME = 120.dp

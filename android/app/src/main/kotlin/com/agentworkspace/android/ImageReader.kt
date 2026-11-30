package com.agentworkspace.android

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.ImageDecoder
import android.net.Uri
import android.provider.OpenableColumns
import androidx.core.graphics.createBitmap
import com.agentworkspace.control.AttachmentRules
import com.agentworkspace.control.Downscale
import com.agentworkspace.control.ImageInput
import java.io.ByteArrayOutputStream
import java.io.IOException
import java.io.InputStream
import java.nio.ByteBuffer

/** An image of the photo picker, ready for a message, or the text when the app refuses it. */
sealed interface PickResult {
    class Ok(
        val input: ImageInput,
        val thumb: Bitmap?,
    ) : PickResult

    data class Refused(
        val message: String,
    ) : PickResult
}

/**
 * The bitmap work of the images (openspec image-attachments, design decision D3): it reads an image
 * of the photo picker, makes a large one smaller with the rule of [Downscale], and decodes thumbnails.
 * Alpha becomes a white background; an animated GIF keeps its first frame.
 */
class ImageReader(
    private val context: Context,
) {
    /** Reads the image at [uri]; it runs off the main thread. */
    fun read(uri: Uri): PickResult {
        val type = context.contentResolver.getType(uri)
        val (name, size) = nameAndSize(uri)
        val problem =
            AttachmentRules.typeProblem(type)
                ?: AttachmentRules.TOO_LARGE.takeIf { size != null && size > AttachmentRules.MAX_INPUT_BYTES }
        if (problem != null || type == null) return PickResult.Refused(problem ?: AttachmentRules.WRONG_TYPE)
        val bytes = bytes(uri) ?: return PickResult.Refused("AW could not read the image.")
        return shrink(bytes, type, name)
    }

    private fun bytes(uri: Uri): ByteArray? =
        try {
            context.contentResolver.openInputStream(uri)?.use { readAtMost(it, AttachmentRules.MAX_INPUT_BYTES + 1) }
        } catch (_: IOException) {
            null
        }

    /** The rule of [Downscale] for [bytes] of [type]. */
    private fun shrink(
        bytes: ByteArray,
        type: String,
        name: String,
    ): PickResult {
        val (width, height) = bounds(bytes) ?: return PickResult.Refused(AttachmentRules.WRONG_TYPE)
        val input =
            when (val result = Downscale.run(bytes.size.toLong(), width, height) { w, h -> jpeg(bytes, w, h) }) {
                Downscale.Result.Keep -> ImageInput(bytes, type, name)
                is Downscale.Result.Encoded -> ImageInput(result.bytes, "image/jpeg", name)
                is Downscale.Result.Refused -> return PickResult.Refused(result.message)
            }
        return PickResult.Ok(input, decode(input.bytes, THUMB_PX))
    }

    private fun nameAndSize(uri: Uri): Pair<String, Long?> {
        val cursor =
            context.contentResolver.query(
                uri,
                arrayOf(OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE),
                null,
                null,
                null,
            )
        cursor?.use {
            if (it.moveToFirst()) {
                val name = it.getColumnIndex(OpenableColumns.DISPLAY_NAME).takeIf { i -> i >= 0 }?.let(it::getString)
                val size =
                    it.getColumnIndex(OpenableColumns.SIZE).takeIf { i -> i >= 0 && !it.isNull(i) }?.let(it::getLong)
                return (name ?: "image") to size
            }
        }
        return "image" to null
    }

    private fun readAtMost(
        stream: InputStream,
        max: Long,
    ): ByteArray {
        val out = ByteArrayOutputStream()
        val buffer = ByteArray(BUFFER)
        var total = 0L
        while (total < max) {
            val n = stream.read(buffer)
            if (n < 0) break
            out.write(buffer, 0, n)
            total += n
        }
        return out.toByteArray()
    }

    companion object {
        /** The long side of the chip thumbnail and of a thread thumbnail in px (96 dp on a 2× screen). */
        const val THUMB_PX = 192

        private const val BUFFER = 64 * 1024

        /** The width and height of an image, or null when the bytes are not an image. */
        fun bounds(bytes: ByteArray): Pair<Int, Int>? {
            val options = BitmapFactory.Options().apply { inJustDecodeBounds = true }
            BitmapFactory.decodeByteArray(bytes, 0, bytes.size, options)
            return if (options.outWidth > 0 && options.outHeight > 0) options.outWidth to options.outHeight else null
        }

        /** The image scaled to [width] × [height], on a white background, as JPEG bytes. */
        fun jpeg(
            bytes: ByteArray,
            width: Int,
            height: Int,
        ): ByteArray {
            val source = ImageDecoder.createSource(ByteBuffer.wrap(bytes))
            val decoded =
                ImageDecoder.decodeBitmap(source) { decoder, _, _ ->
                    decoder.allocator = ImageDecoder.ALLOCATOR_SOFTWARE
                    decoder.setTargetSize(width, height)
                }
            val flat = createBitmap(decoded.width, decoded.height)
            Canvas(flat).apply {
                drawColor(Color.WHITE)
                drawBitmap(decoded, 0f, 0f, null)
            }
            decoded.recycle()
            val out = ByteArrayOutputStream()
            flat.compress(Bitmap.CompressFormat.JPEG, Downscale.QUALITY, out)
            flat.recycle()
            return out.toByteArray()
        }

        /** The image with a long side of about [maxPx] px or less, or null when it does not decode. */
        fun decode(
            bytes: ByteArray,
            maxPx: Int,
        ): Bitmap? {
            val (width, height) = bounds(bytes) ?: return null
            var sample = 1
            while (maxOf(width, height) / (sample * 2) >= maxPx) sample *= 2
            val options = BitmapFactory.Options().apply { inSampleSize = sample }
            return BitmapFactory.decodeByteArray(bytes, 0, bytes.size, options)
        }
    }
}

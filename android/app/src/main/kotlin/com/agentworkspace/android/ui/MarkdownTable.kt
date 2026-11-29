package com.agentworkspace.android.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.Layout
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Constraints
import androidx.compose.ui.unit.dp
import com.mikepenz.markdown.compose.LocalMarkdownColors
import com.mikepenz.markdown.compose.elements.MarkdownTableBasicText
import org.intellij.markdown.ast.ASTNode
import org.intellij.markdown.flavours.gfm.GFMElementTypes.HEADER
import org.intellij.markdown.flavours.gfm.GFMElementTypes.ROW
import org.intellij.markdown.flavours.gfm.GFMTokenTypes.CELL

/**
 * A Markdown table of the phone (openspec fix-mobile-md-table), in place of the table of the renderer:
 * each column has the width of its widest cell, from [TableColumns.MIN] to [TableColumns.MAX], and a
 * cell wraps its text to more lines with no "…". A table wider than its container scrolls horizontally.
 *
 * The layout measures the cells before the first draw, so the table has its full height in its first
 * frame and a list does not move when the person scrolls up (docs/design.md 8.19).
 */
@Composable
internal fun MarkdownTable(
    content: String,
    node: ASTNode,
    style: TextStyle,
) {
    val rows =
        remember(node) {
            node.children
                .filter { it.type == HEADER || it.type == ROW }
                .map { row -> row.children.filter { it.type == CELL } }
        }
    val columns = rows.firstOrNull()?.size ?: 0
    if (columns == 0) return
    val line = MaterialTheme.colorScheme.outlineVariant
    val headerFill = MaterialTheme.colorScheme.onSurface.copy(alpha = HEADER_FILL)
    val shape = RoundedCornerShape(CORNER)
    Box(Modifier.horizontalScroll(rememberScrollState())) {
        Layout(
            modifier =
                Modifier
                    .clip(shape)
                    .background(LocalMarkdownColors.current.tableBackground)
                    .border(1.dp, line, shape),
            content = {
                rows.forEachIndexed { rowIndex, cells ->
                    val header = rowIndex == 0
                    repeat(columns) { column ->
                        val cell = cells.getOrNull(column)
                        Box(
                            Modifier
                                .then(if (header) Modifier.background(headerFill) else Modifier)
                                .cellLines(line, right = column < columns - 1, bottom = rowIndex < rows.size - 1)
                                .padding(horizontal = CELL_PADDING_H, vertical = CELL_PADDING_V),
                        ) {
                            if (cell != null) {
                                MarkdownTableBasicText(
                                    content = content,
                                    cell = cell,
                                    style = if (header) style.copy(fontWeight = FontWeight.Bold) else style,
                                    maxLines = Int.MAX_VALUE,
                                    overflow = TextOverflow.Clip,
                                )
                            }
                        }
                    }
                }
            },
        ) { cells, _ ->
            val min = TableColumns.MIN.roundToPx()
            val max = TableColumns.MAX.roundToPx()
            val oneLine = cells.map { it.maxIntrinsicWidth(Constraints.Infinity) }
            val widths = TableColumns.widths(oneLine, columns, min, max)
            val heights =
                cells.chunked(columns).map { row ->
                    row.withIndex().maxOf { (column, cell) -> cell.minIntrinsicHeight(widths[column]) }
                }
            val placeables =
                cells.mapIndexed { index, cell ->
                    cell.measure(Constraints.fixed(widths[index % columns], heights[index / columns]))
                }
            layout(widths.sum(), heights.sum()) {
                var y = 0
                placeables.chunked(columns).forEachIndexed { row, cellsOfRow ->
                    var x = 0
                    cellsOfRow.forEachIndexed { column, cell ->
                        cell.place(x, y)
                        x += widths[column]
                    }
                    y += heights[row]
                }
            }
        }
    }
}

/** The right and bottom lines of a cell; the border of the table draws the outer lines. */
private fun Modifier.cellLines(
    color: Color,
    right: Boolean,
    bottom: Boolean,
): Modifier =
    drawBehind {
        val stroke = 1.dp.toPx()
        val x = size.width - stroke / 2
        val y = size.height - stroke / 2
        if (right) drawLine(color, Offset(x, 0f), Offset(x, size.height), stroke)
        if (bottom) drawLine(color, Offset(0f, y), Offset(size.width, y), stroke)
    }

/** The width rule of the table columns, with no layout (openspec fix-mobile-md-table). */
internal object TableColumns {
    /** The narrowest column, with its padding. */
    val MIN = 48.dp

    /** The widest column, with its padding: about 30 characters of body text. */
    val MAX = 240.dp

    /**
     * The width of each of [columns] columns: the widest cell of the column, from [min] to [max].
     * [cellWidths] has the width that each cell needs on one line, row by row, header first.
     */
    fun widths(
        cellWidths: List<Int>,
        columns: Int,
        min: Int,
        max: Int,
    ): List<Int> =
        List(columns) { column ->
            val widest = cellWidths.filterIndexed { index, _ -> index % columns == column }.maxOrNull() ?: 0
            widest.coerceIn(min, max)
        }
}

private val CORNER = 8.dp
private val CELL_PADDING_H = 10.dp
private val CELL_PADDING_V = 6.dp

/** The fill of the header row: 4 % of the text color, as the fill of inline code. */
private const val HEADER_FILL = 0.04f

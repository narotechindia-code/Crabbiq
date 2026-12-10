package com.crabbiq.downloader.ui.screens

import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.*
import androidx.compose.material3.*
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalClipboardManager
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.dp
import coil.compose.AsyncImage
import com.crabbiq.downloader.R
import com.crabbiq.downloader.data.DownloadRecord
import com.crabbiq.downloader.engine.MediaInfo
import com.crabbiq.downloader.ui.components.formatBytes

@Composable
fun HomeScreen(
    urlInput: String,
    onUrlChange: (String) -> Unit,
    isLoading: Boolean,
    errorText: String?,
    mediaInfo: MediaInfo?,
    recentDownloads: List<DownloadRecord>,
    onFetch: (String) -> Unit,
    onOpenOptions: () -> Unit,
    onOpenSettings: () -> Unit,
    onSeeAllDownloads: () -> Unit
) {
    val clipboard = LocalClipboardManager.current

    Column(
        modifier = Modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState())
            .padding(horizontal = 20.dp, vertical = 16.dp),
        verticalArrangement = Arrangement.spacedBy(18.dp)
    ) {
        // Top Brand Header
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically
        ) {
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(10.dp)
            ) {
                Image(
                    painter = painterResource(id = R.drawable.crabbiq_logo),
                    contentDescription = "CRABBIQ",
                    modifier = Modifier.size(30.dp)
                )
                Text("CRABBIQ", style = MaterialTheme.typography.titleLarge)
            }
            IconButton(onClick = onOpenSettings) {
                Icon(Icons.Default.Settings, contentDescription = "Settings")
            }
        }

        // Headline
        Text(
            text = buildAnnotatedString {
                append("One Link.\nEverything You Need.\n")
                withStyle(SpanStyle(color = MaterialTheme.colorScheme.primary)) {
                    append("Download It.")
                }
            },
            style = MaterialTheme.typography.displayLarge
        )

        // URL Input Card
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .clip(RoundedCornerShape(16.dp))
                .border(1.5.dp, MaterialTheme.colorScheme.outline, RoundedCornerShape(16.dp))
                .background(MaterialTheme.colorScheme.surface)
                .padding(horizontal = 12.dp, vertical = 6.dp),
            verticalAlignment = Alignment.CenterVertically
        ) {
            Icon(Icons.Default.Link, contentDescription = null, tint = MaterialTheme.colorScheme.onSurfaceVariant)
            Spacer(Modifier.width(8.dp))
            TextField(
                value = urlInput,
                onValueChange = onUrlChange,
                placeholder = { Text("Paste your link here...") },
                singleLine = true,
                colors = TextFieldDefaults.colors(
                    focusedContainerColor = MaterialTheme.colorScheme.surface,
                    unfocusedContainerColor = MaterialTheme.colorScheme.surface,
                    focusedIndicatorColor = MaterialTheme.colorScheme.surface,
                    unfocusedIndicatorColor = MaterialTheme.colorScheme.surface
                ),
                modifier = Modifier.weight(1f)
            )
            if (urlInput.isNotEmpty()) {
                IconButton(onClick = { onUrlChange("") }) {
                    Icon(Icons.Default.Close, contentDescription = "Clear")
                }
            }
            IconButton(onClick = {
                clipboard.getText()?.text?.trim()?.let { if (it.isNotEmpty()) onUrlChange(it) }
            }) {
                Icon(Icons.Default.ContentPaste, contentDescription = "Paste")
            }
        }

        Button(
            onClick = { onFetch(urlInput) },
            enabled = urlInput.isNotBlank() && !isLoading,
            modifier = Modifier
                .fillMaxWidth()
                .height(50.dp),
            shape = RoundedCornerShape(14.dp)
        ) {
            if (isLoading) {
                CircularProgressIndicator(
                    modifier = Modifier.size(20.dp),
                    color = MaterialTheme.colorScheme.onPrimary,
                    strokeWidth = 2.5.dp
                )
                Spacer(Modifier.width(10.dp))
                Text("Fetching...", style = MaterialTheme.typography.labelLarge)
            } else {
                Text("Fetch", style = MaterialTheme.typography.labelLarge)
            }
        }

        if (!errorText.isNullOrBlank()) {
            Box(
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(12.dp))
                    .background(MaterialTheme.colorScheme.primary.copy(alpha = 0.10f))
                    .padding(12.dp)
            ) {
                Text(errorText, color = MaterialTheme.colorScheme.primary, style = MaterialTheme.typography.bodySmall)
            }
        }

        // Media Preview Card if fetched
        if (mediaInfo != null) {
            Card(
                modifier = Modifier
                    .fillMaxWidth()
                    .clickable { onOpenOptions() },
                shape = RoundedCornerShape(18.dp),
                colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface)
            ) {
                Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    if (!mediaInfo.thumbnail.isNullOrBlank()) {
                        AsyncImage(
                            model = mediaInfo.thumbnail,
                            contentDescription = mediaInfo.title,
                            modifier = Modifier
                                .fillMaxWidth()
                                .height(170.dp)
                                .clip(RoundedCornerShape(12.dp)),
                            contentScale = ContentScale.Crop
                        )
                    }
                    Text(mediaInfo.title, style = MaterialTheme.typography.titleMedium, maxLines = 2, overflow = TextOverflow.Ellipsis)
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Text(mediaInfo.source, style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.primary)
                        Button(onClick = onOpenOptions, shape = RoundedCornerShape(10.dp)) {
                            Text("Choose Quality")
                        }
                    }
                }
            }
        }

        // Recent Downloads
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically
        ) {
            Text("Recent Downloads", style = MaterialTheme.typography.titleMedium)
            Text(
                "See All",
                style = MaterialTheme.typography.labelMedium,
                color = MaterialTheme.colorScheme.primary,
                modifier = Modifier.clickable { onSeeAllDownloads() }
            )
        }

        if (recentDownloads.isEmpty()) {
            Text(
                "No downloads yet. Share a link from any app or paste one above.",
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant
            )
        } else {
            recentDownloads.take(3).forEach { dl ->
                Card(
                    modifier = Modifier.fillMaxWidth(),
                    shape = RoundedCornerShape(14.dp),
                    colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface)
                ) {
                    Row(
                        modifier = Modifier.padding(12.dp),
                        horizontalArrangement = Arrangement.spacedBy(12.dp),
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        if (!dl.thumbnail.isNullOrBlank()) {
                            AsyncImage(
                                model = dl.thumbnail,
                                contentDescription = dl.fileName,
                                modifier = Modifier
                                    .size(56.dp, 42.dp)
                                    .clip(RoundedCornerShape(10.dp)),
                                contentScale = ContentScale.Crop
                            )
                        } else {
                            Box(
                                modifier = Modifier
                                    .size(56.dp, 42.dp)
                                    .clip(RoundedCornerShape(10.dp))
                                    .background(MaterialTheme.colorScheme.primary.copy(alpha = 0.12f)),
                                contentAlignment = Alignment.Center
                            ) {
                                Text(dl.format, style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.primary)
                            }
                        }
                        Column(modifier = Modifier.weight(1f)) {
                            Text(dl.fileName, style = MaterialTheme.typography.bodyMedium, fontWeight = FontWeight.SemiBold, maxLines = 1, overflow = TextOverflow.Ellipsis)
                            Text(
                                "${formatBytes(dl.downloadedBytes)} • ${dl.status}",
                                style = MaterialTheme.typography.bodySmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant
                            )
                        }
                    }
                }
            }
        }
    }
}

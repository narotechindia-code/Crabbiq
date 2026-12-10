package com.crabbiq.downloader

import android.content.Intent
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import com.crabbiq.downloader.data.CrabbiqDatabase
import com.crabbiq.downloader.engine.DownloadForegroundService
import com.crabbiq.downloader.engine.MediaExtractor
import com.crabbiq.downloader.engine.MediaInfo
import com.crabbiq.downloader.security.UrlSecurity
import com.crabbiq.downloader.ui.components.DownloadModalSheet
import com.crabbiq.downloader.ui.theme.CrabbiqTheme
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

class ShareModalActivity : ComponentActivity() {

    private var lastShareKey: String? = null

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val db = CrabbiqDatabase(this)
        val settings = db.getSettings()
        val sharedUrl = extractUrlFromIntent(intent)

        if (sharedUrl.isNullOrBlank()) {
            finish()
            return
        }

        setContent {
            var isLoading by remember { mutableStateOf(true) }
            var errorMsg by remember { mutableStateOf<String?>(null) }
            var mediaInfo by remember { mutableStateOf<MediaInfo?>(null) }

            LaunchedEffect(sharedUrl) {
                try {
                    mediaInfo = withContext(Dispatchers.IO) { MediaExtractor.extract(sharedUrl) }
                } catch (e: Exception) {
                    errorMsg = e.message ?: "Could not extract media from link."
                } finally {
                    isLoading = false
                }
            }

            CrabbiqTheme(themeMode = settings.theme, accentHex = settings.accentColor) {
                Box(modifier = Modifier.fillMaxSize(), contentAlignment = Alignment.BottomCenter) {
                    if (isLoading) {
                        Card(
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(16.dp),
                            shape = RoundedCornerShape(24.dp),
                            colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.background)
                        ) {
                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .padding(22.dp),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(14.dp)
                            ) {
                                CircularProgressIndicator(modifier = Modifier.size(26.dp), strokeWidth = 3.dp)
                                Column {
                                    Text("CRABBIQ", style = MaterialTheme.typography.titleMedium)
                                    Text(
                                        "Fetching media formats...",
                                        style = MaterialTheme.typography.bodySmall,
                                        color = MaterialTheme.colorScheme.onSurfaceVariant
                                    )
                                }
                            }
                        }
                    } else if (errorMsg != null) {
                        Card(
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(16.dp),
                            shape = RoundedCornerShape(24.dp),
                            colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.background)
                        ) {
                            Column(
                                modifier = Modifier.padding(20.dp),
                                verticalArrangement = Arrangement.spacedBy(12.dp)
                            ) {
                                Text("Could not fetch link", style = MaterialTheme.typography.titleMedium)
                                Text(errorMsg!!, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.primary)
                                Button(
                                    onClick = { finish() },
                                    modifier = Modifier.fillMaxWidth(),
                                    shape = RoundedCornerShape(12.dp)
                                ) {
                                    Text("Close")
                                }
                            }
                        }
                    } else if (mediaInfo != null) {
                        DownloadModalSheet(
                            mediaInfo = mediaInfo!!,
                            onDismiss = { finish() },
                            onStartDownload = { option ->
                                DownloadForegroundService.enqueue(this@ShareModalActivity, mediaInfo!!, option)
                                finish()
                            }
                        )
                    }
                }
            }
        }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
    }

    private fun extractUrlFromIntent(intent: Intent?): String? {
        if (intent == null) return null
        val raw = when (intent.action) {
            Intent.ACTION_SEND -> intent.getStringExtra(Intent.EXTRA_TEXT)
            Intent.ACTION_VIEW -> intent.dataString
            else -> intent.getStringExtra("shared_url")
        } ?: return null
        val extracted = UrlSecurity.extractFirstUrl(raw) ?: return null
        val key = "${intent.action}:$extracted"
        if (key == lastShareKey) return null
        lastShareKey = key
        return extracted
    }
}

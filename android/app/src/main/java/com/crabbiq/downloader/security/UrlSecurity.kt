package com.crabbiq.downloader.security

import java.net.Inet4Address
import java.net.Inet6Address
import java.net.InetAddress
import java.net.URL

object UrlSecurity {
    private val URL_REGEX = Regex("""https?://[^\s<>"']+""", RegexOption.IGNORE_CASE)

    fun extractFirstUrl(text: String?): String? {
        if (text.isNullOrBlank()) return null
        val match = URL_REGEX.find(text.trim()) ?: return null
        return match.value.trimEnd('.', ',', ';', ')', ']')
    }

    fun isPrivateOrReserved(addr: InetAddress): Boolean {
        if (addr.isAnyLocalAddress || addr.isLoopbackAddress || addr.isLinkLocalAddress ||
            addr.isSiteLocalAddress || addr.isMulticastAddress) {
            return true
        }
        if (addr is Inet4Address) {
            val b = addr.address
            val a = b[0].toInt() and 0xFF
            val c = b[1].toInt() and 0xFF
            if (a == 10 || a == 127 || a == 0) return true
            if (a == 100 && c in 64..127) return true
            if (a == 169 && c == 254) return true
            if (a == 172 && c in 16..31) return true
            if (a == 192 && c == 168) return true
            if (a >= 224) return true
        }
        if (addr is Inet6Address) {
            val firstByte = addr.address[0].toInt() and 0xFF
            if ((firstByte and 0xFE) == 0xFC) return true // fc00::/7
        }
        return false
    }

    fun validateRemoteUrl(rawUrl: String): URL {
        val trimmed = rawUrl.trim()
        require(trimmed.isNotEmpty() && trimmed.length <= 4096) { "Invalid URL." }
        val url = URL(trimmed)
        val proto = url.protocol.lowercase()
        require(proto == "http" || proto == "https") { "Only HTTP and HTTPS links are supported." }
        val host = url.host.lowercase()
        require(host.isNotEmpty() && host != "localhost" && !host.endsWith(".local") && !host.endsWith(".internal")) {
            "Local or internal network addresses are blocked."
        }
        val addresses = InetAddress.getAllByName(host)
        require(addresses.isNotEmpty()) { "Could not resolve hostname." }
        for (addr in addresses) {
            require(!isPrivateOrReserved(addr)) { "Private or reserved IP addresses are blocked." }
        }
        return url
    }

    fun sanitizeFilename(name: String, fallback: String = "download"): String {
        val base = name.substringAfterLast('/').substringAfterLast('\\')
            .replace(Regex("""[<>:"/\\|?*\x00-\x1F]"""), "_")
            .trim(' ', '.')
        return if (base.isEmpty()) fallback else base.take(160)
    }
}

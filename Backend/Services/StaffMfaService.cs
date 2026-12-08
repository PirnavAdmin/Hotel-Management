using System.Buffers.Binary;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using Microsoft.Extensions.Configuration;

namespace HMS.Services;

/// <summary>
/// Provides cryptographic TOTP MFA provisioning, verification, AES-256-GCM secret storage,
/// single-use hashed recovery codes, and short-lived signed login challenge tokens.
/// </summary>
public class StaffMfaService
{
    private const string Base32Alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
    private const string EncryptedPrefix = "v1:";
    private const int TotpStepSeconds = 30;
    private const int TotpDigits = 6;
    private const int RecoveryCodeCount = 8;

    private readonly IConfiguration _configuration;

    public StaffMfaService(IConfiguration configuration)
    {
        _configuration = configuration;
    }

    public sealed class StoredRecoveryCode
    {
        public string Hash { get; set; } = string.Empty;
        public DateTime? UsedAt { get; set; }
    }

    public sealed class MfaChallengePayload
    {
        public long UserId { get; set; }
        public DateTime ExpiresAtUtc { get; set; }
        public string Nonce { get; set; } = string.Empty;
        public string Purpose { get; set; } = "staff_mfa_challenge";
    }

    /// <summary>
    /// Generates a cryptographically random 160-bit Base32 TOTP shared secret.
    /// </summary>
    public string GenerateBase32Secret(int byteLength = 20)
    {
        Span<byte> randomBytes = stackalloc byte[byteLength];
        RandomNumberGenerator.Fill(randomBytes);
        return EncodeBase32(randomBytes);
    }

    /// <summary>
    /// Formats a standard otpauth:// provisioning URI compatible with authenticator apps.
    /// </summary>
    public string BuildOtpAuthUri(string issuer, string accountName, string base32Secret)
    {
        var cleanIssuer = string.IsNullOrWhiteSpace(issuer) ? "PIRNAV HMS" : issuer.Trim();
        var cleanAccount = string.IsNullOrWhiteSpace(accountName) ? "staff" : accountName.Trim();
        var label = $"{Uri.EscapeDataString(cleanIssuer)}:{Uri.EscapeDataString(cleanAccount)}";
        return $"otpauth://totp/{label}?secret={Uri.EscapeDataString(base32Secret)}&issuer={Uri.EscapeDataString(cleanIssuer)}&algorithm=SHA1&digits={TotpDigits}&period={TotpStepSeconds}";
    }

    /// <summary>
    /// Computes the 6-digit RFC 6238 TOTP code for the specified UTC timestamp.
    /// </summary>
    public string ComputeTotpCode(string base32Secret, DateTime utcNow)
    {
        byte[] key = DecodeBase32(base32Secret);
        long counter = new DateTimeOffset(DateTime.SpecifyKind(utcNow, DateTimeKind.Utc)).ToUnixTimeSeconds() / TotpStepSeconds;

        Span<byte> counterBytes = stackalloc byte[8];
        BinaryPrimitives.WriteInt64BigEndian(counterBytes, counter);

        byte[] hash = HMACSHA1.HashData(key, counterBytes);
        int offset = hash[^1] & 0x0F;
        int binary = ((hash[offset] & 0x7F) << 24)
            | ((hash[offset + 1] & 0xFF) << 16)
            | ((hash[offset + 2] & 0xFF) << 8)
            | (hash[offset + 3] & 0xFF);

        int otp = binary % 1_000_000;
        return otp.ToString("D6");
    }

    /// <summary>
    /// Verifies a 6-digit TOTP code against +/- 1 time-step window with constant-time comparison.
    /// </summary>
    public bool VerifyTotpCode(string base32Secret, string? code, DateTime? utcNow = null, int stepWindow = 1)
    {
        if (string.IsNullOrWhiteSpace(base32Secret) || string.IsNullOrWhiteSpace(code))
        {
            return false;
        }

        string clean = code.Trim().Replace(" ", "");
        if (clean.Length != TotpDigits || !clean.All(char.IsDigit))
        {
            return false;
        }

        DateTime now = utcNow ?? DateTime.UtcNow;
        byte[] providedBytes = Encoding.UTF8.GetBytes(clean);

        try
        {
            for (int delta = -stepWindow; delta <= stepWindow; delta++)
            {
                string expected = ComputeTotpCode(base32Secret, now.AddSeconds(delta * TotpStepSeconds));
                byte[] expectedBytes = Encoding.UTF8.GetBytes(expected);
                if (CryptographicOperations.FixedTimeEquals(providedBytes, expectedBytes))
                {
                    return true;
                }
            }
        }
        catch
        {
            return false;
        }

        return false;
    }

    /// <summary>
    /// Encrypts a TOTP secret using AES-256-GCM with an authenticated tag.
    /// </summary>
    public string EncryptSecret(string plaintextSecret)
    {
        byte[] key = DeriveKey("pirnav-mfa-secret-v1");
        byte[] nonce = new byte[12];
        RandomNumberGenerator.Fill(nonce);
        byte[] plaintextBytes = Encoding.UTF8.GetBytes(plaintextSecret);
        byte[] cipherBytes = new byte[plaintextBytes.Length];
        byte[] tag = new byte[16];

        using var aesGcm = new AesGcm(key, 16);
        aesGcm.Encrypt(nonce, plaintextBytes, cipherBytes, tag);

        return $"{EncryptedPrefix}{Convert.ToBase64String(nonce)}:{Convert.ToBase64String(cipherBytes)}:{Convert.ToBase64String(tag)}";
    }

    /// <summary>
    /// Decrypts a previously encrypted TOTP secret.
    /// </summary>
    public string? DecryptSecret(string? encryptedSecret)
    {
        if (string.IsNullOrWhiteSpace(encryptedSecret) || !encryptedSecret.StartsWith(EncryptedPrefix, StringComparison.Ordinal))
        {
            return null;
        }

        string[] parts = encryptedSecret[EncryptedPrefix.Length..].Split(':');
        if (parts.Length != 3)
        {
            return null;
        }

        try
        {
            byte[] key = DeriveKey("pirnav-mfa-secret-v1");
            byte[] nonce = Convert.FromBase64String(parts[0]);
            byte[] cipherBytes = Convert.FromBase64String(parts[1]);
            byte[] tag = Convert.FromBase64String(parts[2]);
            byte[] plaintextBytes = new byte[cipherBytes.Length];

            using var aesGcm = new AesGcm(key, 16);
            aesGcm.Decrypt(nonce, cipherBytes, tag, plaintextBytes);
            return Encoding.UTF8.GetString(plaintextBytes);
        }
        catch
        {
            return null;
        }
    }

    /// <summary>
    /// Generates human-readable single-use recovery codes and their salted SHA-256 storage representation.
    /// </summary>
    public (List<string> PlaintextCodes, string SerializedHashesJson) GenerateRecoveryCodes(int count = RecoveryCodeCount)
    {
        var plaintext = new List<string>(count);
        var stored = new List<StoredRecoveryCode>(count);
        const string chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
        Span<byte> bytes = stackalloc byte[8];

        for (int i = 0; i < count; i++)
        {
            RandomNumberGenerator.Fill(bytes);
            var sb = new StringBuilder(9);
            for (int j = 0; j < 8; j++)
            {
                if (j == 4) sb.Append('-');
                sb.Append(chars[bytes[j] % chars.Length]);
            }

            string code = sb.ToString();
            plaintext.Add(code);
            stored.Add(new StoredRecoveryCode
            {
                Hash = HashRecoveryCode(code),
                UsedAt = null
            });
        }

        return (plaintext, JsonSerializer.Serialize(stored));
    }

    /// <summary>
    /// Verifies and consumes one unused recovery code, returning updated JSON if valid.
    /// </summary>
    public bool TryConsumeRecoveryCode(string? existingJson, string? candidateCode, out string updatedJson)
    {
        updatedJson = existingJson ?? "[]";
        if (string.IsNullOrWhiteSpace(existingJson) || string.IsNullOrWhiteSpace(candidateCode))
        {
            return false;
        }

        List<StoredRecoveryCode>? entries;
        try
        {
            entries = JsonSerializer.Deserialize<List<StoredRecoveryCode>>(existingJson);
        }
        catch
        {
            return false;
        }

        if (entries == null || entries.Count == 0)
        {
            return false;
        }

        string normalized = NormalizeRecoveryCode(candidateCode);
        if (string.IsNullOrEmpty(normalized))
        {
            return false;
        }

        foreach (var entry in entries)
        {
            if (entry.UsedAt != null) continue;
            if (VerifyRecoveryCodeHash(normalized, entry.Hash))
            {
                entry.UsedAt = DateTime.UtcNow;
                updatedJson = JsonSerializer.Serialize(entries);
                return true;
            }
        }

        return false;
    }

    public int CountRemainingRecoveryCodes(string? existingJson)
    {
        if (string.IsNullOrWhiteSpace(existingJson)) return 0;
        try
        {
            var entries = JsonSerializer.Deserialize<List<StoredRecoveryCode>>(existingJson);
            return entries?.Count(e => e.UsedAt == null) ?? 0;
        }
        catch
        {
            return 0;
        }
    }

    /// <summary>
    /// Issues a signed short-lived challenge token bound to a specific userId (cannot be used as a session JWT).
    /// </summary>
    public string CreateChallengeToken(long userId, int expiryMinutes = 5)
    {
        var payload = new MfaChallengePayload
        {
            UserId = userId,
            ExpiresAtUtc = DateTime.UtcNow.AddMinutes(Math.Clamp(expiryMinutes, 1, 15)),
            Nonce = Convert.ToBase64String(RandomNumberGenerator.GetBytes(16)),
            Purpose = "staff_mfa_challenge"
        };

        string json = JsonSerializer.Serialize(payload);
        string payloadB64 = Base64UrlEncode(Encoding.UTF8.GetBytes(json));
        byte[] sig = HMACSHA256.HashData(DeriveKey("pirnav-mfa-challenge-v1"), Encoding.UTF8.GetBytes(payloadB64));
        return $"{payloadB64}.{Base64UrlEncode(sig)}";
    }

    /// <summary>
    /// Validates signature, purpose, and expiration of a challenge token.
    /// </summary>
    public bool TryValidateChallengeToken(string? token, out long userId)
    {
        userId = 0;
        if (string.IsNullOrWhiteSpace(token)) return false;

        string[] parts = token.Trim().Split('.');
        if (parts.Length != 2) return false;

        try
        {
            byte[] providedSig = Base64UrlDecode(parts[1]);
            byte[] expectedSig = HMACSHA256.HashData(DeriveKey("pirnav-mfa-challenge-v1"), Encoding.UTF8.GetBytes(parts[0]));
            if (!CryptographicOperations.FixedTimeEquals(providedSig, expectedSig))
            {
                return false;
            }

            string json = Encoding.UTF8.GetString(Base64UrlDecode(parts[0]));
            var payload = JsonSerializer.Deserialize<MfaChallengePayload>(json);
            if (payload == null
                || !string.Equals(payload.Purpose, "staff_mfa_challenge", StringComparison.Ordinal)
                || payload.UserId <= 0
                || payload.ExpiresAtUtc <= DateTime.UtcNow)
            {
                return false;
            }

            userId = payload.UserId;
            return true;
        }
        catch
        {
            return false;
        }
    }

    private byte[] DeriveKey(string context)
    {
        string? rawKey =
            Environment.GetEnvironmentVariable("MFA_ENCRYPTION_KEY") ??
            _configuration["Security:MfaEncryptionKey"] ??
            Environment.GetEnvironmentVariable("JWT_SECRET_KEY") ??
            _configuration["Jwt:Key"];

        if (string.IsNullOrWhiteSpace(rawKey))
        {
            throw new InvalidOperationException("MFA encryption / JWT signing key is missing from configuration.");
        }

        return SHA256.HashData(Encoding.UTF8.GetBytes($"{context}:{rawKey}"));
    }

    private static string NormalizeRecoveryCode(string code)
    {
        var clean = new StringBuilder(code.Length);
        foreach (char c in code.Trim().ToUpperInvariant())
        {
            if (char.IsLetterOrDigit(c))
            {
                clean.Append(c);
            }
        }
        return clean.ToString();
    }

    private static string HashRecoveryCode(string plaintextCode)
    {
        string normalized = NormalizeRecoveryCode(plaintextCode);
        byte[] salt = RandomNumberGenerator.GetBytes(16);
        byte[] input = Combine(salt, Encoding.UTF8.GetBytes(normalized));
        byte[] hash = SHA256.HashData(input);
        return $"s256:{Convert.ToBase64String(salt)}:{Convert.ToBase64String(hash)}";
    }

    private static bool VerifyRecoveryCodeHash(string normalizedCode, string storedHash)
    {
        if (string.IsNullOrWhiteSpace(storedHash) || !storedHash.StartsWith("s256:", StringComparison.Ordinal))
        {
            return false;
        }

        string[] parts = storedHash.Split(':');
        if (parts.Length != 3) return false;

        try
        {
            byte[] salt = Convert.FromBase64String(parts[1]);
            byte[] expected = Convert.FromBase64String(parts[2]);
            byte[] actual = SHA256.HashData(Combine(salt, Encoding.UTF8.GetBytes(normalizedCode)));
            return CryptographicOperations.FixedTimeEquals(actual, expected);
        }
        catch
        {
            return false;
        }
    }

    private static byte[] Combine(byte[] a, byte[] b)
    {
        byte[] result = new byte[a.Length + b.Length];
        Buffer.BlockCopy(a, 0, result, 0, a.Length);
        Buffer.BlockCopy(b, 0, result, a.Length, b.Length);
        return result;
    }

    private static string EncodeBase32(ReadOnlySpan<byte> data)
    {
        if (data.IsEmpty) return string.Empty;
        var sb = new StringBuilder((data.Length * 8 + 4) / 5);
        int buffer = data[0];
        int next = 1;
        int bitsLeft = 8;

        while (bitsLeft > 0 || next < data.Length)
        {
            if (bitsLeft < 5)
            {
                if (next < data.Length)
                {
                    buffer = (buffer << 8) | data[next++];
                    bitsLeft += 8;
                }
                else
                {
                    int pad = 5 - bitsLeft;
                    buffer <<= pad;
                    bitsLeft += pad;
                }
            }

            int index = (buffer >> (bitsLeft - 5)) & 0x1F;
            bitsLeft -= 5;
            sb.Append(Base32Alphabet[index]);
        }

        return sb.ToString();
    }

    private static byte[] DecodeBase32(string base32)
    {
        string clean = base32.Trim().TrimEnd('=').Replace(" ", "").ToUpperInvariant();
        if (string.IsNullOrEmpty(clean)) return Array.Empty<byte>();

        var output = new List<byte>((clean.Length * 5) / 8);
        int buffer = 0;
        int bitsLeft = 0;

        foreach (char c in clean)
        {
            int val = Base32Alphabet.IndexOf(c);
            if (val < 0) throw new FormatException("Invalid Base32 character in TOTP secret.");

            buffer = (buffer << 5) | val;
            bitsLeft += 5;

            if (bitsLeft >= 8)
            {
                output.Add((byte)((buffer >> (bitsLeft - 8)) & 0xFF));
                bitsLeft -= 8;
            }
        }

        return output.ToArray();
    }

    private static string Base64UrlEncode(byte[] bytes) =>
        Convert.ToBase64String(bytes).TrimEnd('=').Replace('+', '-').Replace('/', '_');

    private static byte[] Base64UrlDecode(string input)
    {
        string padded = input.Replace('-', '+').Replace('_', '/');
        int mod = padded.Length % 4;
        if (mod > 0) padded += new string('=', 4 - mod);
        return Convert.FromBase64String(padded);
    }
}

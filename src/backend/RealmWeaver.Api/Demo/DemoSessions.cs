using System.Security.Cryptography;

using Microsoft.AspNetCore.DataProtection;

namespace RealmWeaver.Api.Demo;

/// <summary>
/// A visitor's session: their player id in a cookie that Data Protection signs and encrypts, so it can't be read or
/// forged. It isn't authentication (ADR 0015): clearing the cookie just makes a new visitor.
/// </summary>
public sealed class DemoSessions(IDataProtectionProvider dataProtection)
{
    /// <summary><c>__Host-</c>: the browser only accepts it Secure, for the whole site and from this host alone.</summary>
    public const string CookieName = "__Host-rw-demo";

    private readonly ITimeLimitedDataProtector protector =
        dataProtection.CreateProtector("RealmWeaver.Demo.Session.v1").ToTimeLimitedDataProtector();

    /// <summary>The session's player, or null when there's no cookie or it's forged, tampered with or expired.</summary>
    public Guid? PlayerId(HttpContext http)
    {
        if (!http.Request.Cookies.TryGetValue(CookieName, out var value) || string.IsNullOrEmpty(value))
        {
            return null;
        }

        try
        {
            return Guid.TryParse(protector.Unprotect(value, out _), out var playerId) ? playerId : null;
        }
        catch (CryptographicException)
        {
            return null;
        }
    }

    /// <summary>
    /// Starts a session for <paramref name="playerId"/> that ends at <paramref name="expires"/> (the next reset). The
    /// expiry is inside the signed value too, so an old cookie a client keeps is still refused.
    /// </summary>
    public void Start(HttpContext http, Guid playerId, DateTimeOffset expires) =>
        http.Response.Cookies.Append(CookieName, protector.Protect(playerId.ToString("D"), expires), new CookieOptions
        {
            HttpOnly = true,
            Secure = true,
            SameSite = SameSiteMode.Lax,
            Path = "/",
            Expires = expires,
            IsEssential = true,
        });
}

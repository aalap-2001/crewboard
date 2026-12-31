<?php
/**
 * Keeps a person's Google Calendar connected until they press Disconnect.
 *
 * Google's calendar pass lasts one hour. Renewing it without a window needs the client secret, which can't be in the
 * browser, so this small script does it. It stores nothing on the server: the person's long-lasting Google key is
 * encrypted and kept in their own browser, in a cookie that page scripts can't read.
 *
 * The secret comes from .ht-google.php next to this file, written by the deploy workflow from the GitHub secret
 * GOOGLE_CLIENT_SECRET. Without it this answers "off" and OneDesk uses Google's one-hour connection.
 */
declare(strict_types=1);
ini_set('display_errors', '0');
header('Content-Type: application/json');
header('Cache-Control: no-store');
header('X-Content-Type-Options: nosniff');

const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const REVOKE_URL = 'https://oauth2.googleapis.com/revoke';
const SCOPE = 'https://www.googleapis.com/auth/calendar.events';
const KEEP = 400 * 86400; // The longest a browser keeps a cookie. Every renewal starts it again.

function answer(int $status, array $body): never {
    http_response_code($status);
    echo json_encode($body);
    exit;
}

// Only OneDesk's own pages may ask: same site, and with a header other sites can't send.
$origin = $_SERVER['HTTP_ORIGIN'] ?? '';
$host = $_SERVER['HTTP_HOST'] ?? '';
if (($_SERVER['REQUEST_METHOD'] ?? '') !== 'POST') answer(405, ['error' => 'method']);
if ($host === '' || $origin !== "https://$host" || ($_SERVER['HTTP_X_REQUESTED_WITH'] ?? '') !== 'XmlHttpRequest') answer(403, ['error' => 'origin']);

$file = __DIR__ . '/.ht-google.php';
$secret = is_file($file) ? include $file : '';
if (!is_string($secret) || $secret === '' || !function_exists('curl_init') || !function_exists('openssl_encrypt')) answer(200, ['on' => false]);

$in = json_decode((string) file_get_contents('php://input', false, null, 0, 8192), true);
if (!is_array($in)) answer(400, ['error' => 'input']);
$text = fn(string $k, string $pattern): string => is_string($in[$k] ?? null) && preg_match($pattern, $in[$k]) ? $in[$k] : '';
$action = $text('action', '/^[a-z]{1,12}$/D');
if ($action === 'status') answer(200, ['on' => true]);

$uid = $text('uid', '/^[A-Za-z0-9_-]{1,128}$/D');
$client = $text('clientId', '/^[0-9A-Za-z-]{1,120}\.apps\.googleusercontent\.com$/D');
if ($uid === '' || $client === '') answer(400, ['error' => 'input']);

$cookie = '__Secure-onedesk-gcal-' . substr(hash('sha256', $uid), 0, 16);
$key = hash_hkdf('sha256', $secret, 32, 'onedesk-gcal-cookie');

function put(string $name, string $value, int $expires): void {
    setcookie($name, $value, ['expires' => $expires, 'path' => dirname($_SERVER['SCRIPT_NAME']), 'secure' => true, 'httponly' => true, 'samesite' => 'Strict']);
}
function seal(string $plain, string $key, string $uid): string {
    $iv = random_bytes(12);
    $tag = '';
    $sealed = openssl_encrypt($plain, 'aes-256-gcm', $key, OPENSSL_RAW_DATA, $iv, $tag, $uid);
    return rtrim(strtr(base64_encode($iv . $tag . $sealed), '+/', '-_'), '=');
}
function unseal(string $value, string $key, string $uid): string {
    $raw = base64_decode(strtr($value, '-_', '+/'), true);
    if ($raw === false || strlen($raw) < 29) return '';
    $plain = openssl_decrypt(substr($raw, 28), 'aes-256-gcm', $key, OPENSSL_RAW_DATA, substr($raw, 0, 12), substr($raw, 12, 16), $uid);
    return is_string($plain) ? $plain : '';
}
/** Google's answer as [status, body]; status 0 when it can't be reached. */
function google(string $url, array $fields): array {
    $c = curl_init($url);
    curl_setopt_array($c, [CURLOPT_POST => true, CURLOPT_POSTFIELDS => http_build_query($fields), CURLOPT_RETURNTRANSFER => true, CURLOPT_CONNECTTIMEOUT => 8, CURLOPT_TIMEOUT => 15]);
    $body = curl_exec($c);
    $status = (int) curl_getinfo($c, CURLINFO_RESPONSE_CODE);
    $json = is_string($body) ? json_decode($body, true) : null;
    return [is_string($body) ? $status : 0, is_array($json) ? $json : []];
}

$stored = is_string($_COOKIE[$cookie] ?? null) ? unseal($_COOKIE[$cookie], $key, $uid) : '';

if ($action === 'connect') {
    $code = $text('code', '/^[\x21-\x7e]{1,2048}$/D');
    if ($code === '') answer(400, ['error' => 'input']);
    // Google's window hands the code over under one of these two names.
    foreach (['postmessage', $origin] as $redirect) {
        [$status, $r] = google(TOKEN_URL, ['grant_type' => 'authorization_code', 'code' => $code, 'client_id' => $client, 'client_secret' => $secret, 'redirect_uri' => $redirect]);
        if (($r['error'] ?? '') !== 'redirect_uri_mismatch') break;
    }
    if ($status !== 200 || !is_string($r['access_token'] ?? null)) {
        $why = is_string($r['error'] ?? null) && preg_match('/^[a-z_]{1,40}$/D', $r['error']) ? $r['error'] : 'google';
        answer($status === 0 || $status >= 500 ? 503 : 400, ['error' => $why]);
    }
    if (!in_array(SCOPE, explode(' ', (string) ($r['scope'] ?? '')), true)) answer(400, ['error' => 'scope']);
    if (is_string($r['refresh_token'] ?? null)) {
        $stored = $r['refresh_token'];
        put($cookie, seal($stored, $key, $uid), time() + KEEP);
    }
    answer(200, ['token' => $r['access_token'], 'expiresIn' => (int) ($r['expires_in'] ?? 3600), 'lasting' => $stored !== '']);
}

if ($action === 'renew') {
    if ($stored === '') answer(200, ['reconnect' => true]);
    [$status, $r] = google(TOKEN_URL, ['grant_type' => 'refresh_token', 'refresh_token' => $stored, 'client_id' => $client, 'client_secret' => $secret]);
    if ($status === 200 && is_string($r['access_token'] ?? null)) {
        if (is_string($r['refresh_token'] ?? null)) $stored = $r['refresh_token'];
        put($cookie, seal($stored, $key, $uid), time() + KEEP);
        answer(200, ['token' => $r['access_token'], 'expiresIn' => (int) ($r['expires_in'] ?? 3600), 'lasting' => true]);
    }
    // Access was taken away in the person's Google account: only they can give it again.
    if (($r['error'] ?? '') === 'invalid_grant') {
        put($cookie, '', 1);
        answer(200, ['reconnect' => true]);
    }
    answer(503, ['error' => 'google']);
}

if ($action === 'disconnect') {
    if ($stored !== '') google(REVOKE_URL, ['token' => $stored]);
    put($cookie, '', 1);
    answer(200, ['done' => true]);
}

answer(400, ['error' => 'input']);

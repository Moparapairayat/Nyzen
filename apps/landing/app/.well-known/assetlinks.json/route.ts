/**
 * Tells Android that nyzen.one/pay/ links belong to the NyZen app. Needs the SHA-256 fingerprint
 * of the app's signing certificate (ANDROID_CERT_SHA256; several may be given, comma-separated,
 * e.g. the Play signing key and the upload key). Without it there is no file, rather than a
 * wrong one.
 */
export function GET() {
  const fingerprints = (process.env.ANDROID_CERT_SHA256 ?? '')
    .split(',')
    .map((value) => value.trim().toUpperCase())
    .filter(Boolean);
  if (!fingerprints.length) return new Response('Not configured', { status: 404 });

  return Response.json(
    [
      {
        relation: ['delegate_permission/common.handle_all_urls'],
        target: { namespace: 'android_app', package_name: 'com.nyzen.user', sha256_cert_fingerprints: fingerprints },
      },
    ],
    { headers: { 'Cache-Control': 'public, max-age=3600' } },
  );
}

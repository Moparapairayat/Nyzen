/**
 * Tells iPhones that nyzen.one/pay/ links (and /open/, the buttons in our emails) belong to the
 * NyZen app, so tapping one opens the app.
 * Needs the Apple developer team ID (APPLE_TEAM_ID); without it there is no file, rather than a
 * wrong one.
 */
export function GET() {
  const teamId = (process.env.APPLE_TEAM_ID ?? '').trim();
  if (!teamId) return new Response('Not configured', { status: 404 });

  return Response.json(
    {
      applinks: {
        details: [
          {
            appIDs: [`${teamId}.com.nyzen.user`],
            components: [
              { '/': '/pay/*', comment: 'Payment links' },
              { '/': '/open/*', comment: 'Buttons in NyZen emails' },
            ],
          },
        ],
      },
    },
    { headers: { 'Cache-Control': 'public, max-age=3600' } },
  );
}

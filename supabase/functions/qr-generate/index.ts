import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

const QR_SECRET = Deno.env.get('QR_SECRET') ?? 'gps-qr-secret-changeme';
const SCHEMA = Deno.env.get('SUPABASE_SCHEMA') ?? 'transport';
const BUCKET_MS = 120_000;

async function generateQrToken(tripId: number | string, bucket: number): Promise<string> {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    'raw',
    enc.encode(QR_SECRET),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sig = await crypto.subtle.sign('HMAC', key, enc.encode(`${tripId}::${bucket}`));
  return Array.from(new Uint8Array(sig))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
    .slice(0, 24);
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });

  try {
    const authHeader = req.headers.get('Authorization');
    if (!authHeader) {
      return new Response(JSON.stringify({ error: 'Unauthorized' }), { status: 401, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
    }

    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    const anonKey = Deno.env.get('SUPABASE_ANON_KEY')!;

    const userClient = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authHeader } },
      db: { schema: SCHEMA },
    });
    const { data: { user } } = await userClient.auth.getUser();
    if (!user) {
      return new Response(JSON.stringify({ error: 'Unauthorized' }), { status: 401, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
    }

    const db = createClient(supabaseUrl, serviceKey, { db: { schema: SCHEMA } });
    const { data: profile } = await db.from('profiles').select('role').eq('id', user.id).single();
    if (!profile || profile.role !== 'driver') {
      return new Response(JSON.stringify({ error: 'Forbidden' }), { status: 403, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
    }

    const { data: trip } = await db
      .from('trips')
      .select('id, bus_id')
      .eq('driver_id', user.id)
      .eq('status', 'active')
      .maybeSingle();

    if (!trip) {
      return new Response(JSON.stringify({ error: 'No active trip' }), { status: 404, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
    }

    const bucket = Math.floor(Date.now() / BUCKET_MS);
    const token = await generateQrToken(trip.id, bucket);
    const expiresMs = BUCKET_MS - (Date.now() % BUCKET_MS);
    const qrPayload = JSON.stringify({ trip_id: trip.id, token, v: 1 });

    return new Response(
      JSON.stringify({
        trip_id: trip.id,
        qr_data: qrPayload,
        token,
        expires_in: Math.ceil(expiresMs / 1000),
      }),
      { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  } catch (err) {
    return new Response(JSON.stringify({ error: (err as Error).message }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
});

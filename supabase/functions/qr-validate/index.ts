import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

const QR_SECRET = Deno.env.get('QR_SECRET') ?? 'gps-qr-secret-changeme';
const SCHEMA = Deno.env.get('DB_SCHEMA') ?? 'transport';
const BUCKET_MS = 120_000;

async function signBucket(tripId: number | string, bucket: number): Promise<string> {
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

async function validateToken(tripId: number | string, token: string): Promise<boolean> {
  const now = Math.floor(Date.now() / BUCKET_MS);
  for (const bucket of [now, now - 1]) {
    if ((await signBucket(tripId, bucket)) === token) return true;
  }
  return false;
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
    if (!profile || profile.role !== 'student') {
      return new Response(JSON.stringify({ error: 'Students only' }), { status: 403, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
    }

    const body = await req.json();
    const action: 'checkin' | 'checkout' = body.action === 'checkout' ? 'checkout' : 'checkin';
    let tripId = body.trip_id;
    let token = body.token;

    if (body.qr_data && (!tripId || !token)) {
      const parsed = JSON.parse(body.qr_data);
      tripId = parsed.trip_id;
      token = parsed.token;
    }

    if (!tripId || !token) {
      return new Response(JSON.stringify({ error: 'trip_id and token required' }), { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
    }

    if (!(await validateToken(tripId, token))) {
      return new Response(JSON.stringify({ error: 'Invalid or expired QR code. Please scan again.' }), { status: 422, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
    }

    const { data: trip } = await db
      .from('trips')
      .select('id')
      .eq('id', tripId)
      .eq('status', 'active')
      .maybeSingle();

    if (!trip) {
      return new Response(JSON.stringify({ error: 'Trip is no longer active' }), { status: 404, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
    }

    const { data: existing } = await db
      .from('attendance')
      .select('id, checkout_time')
      .eq('trip_id', tripId)
      .eq('student_id', user.id)
      .maybeSingle();

    if (action === 'checkout') {
      if (!existing) {
        return new Response(JSON.stringify({ error: 'You are not checked in for this trip yet.' }), { status: 404, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
      }
      if (existing.checkout_time) {
        return new Response(JSON.stringify({ error: 'Already checked out for this trip' }), { status: 409, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
      }
      const { error } = await db
        .from('attendance')
        .update({ checkout_time: new Date().toISOString() })
        .eq('id', existing.id);

      if (error) {
        return new Response(JSON.stringify({ error: error.message }), { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
      }

      return new Response(JSON.stringify({ success: true, action: 'checkout', message: 'Checked out successfully!' }), {
        status: 200,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    if (existing) {
      return new Response(JSON.stringify({ error: 'Already checked in for this trip' }), { status: 409, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
    }

    const { error } = await db.from('attendance').insert({
      student_id: user.id,
      trip_id: tripId,
      boarding_time: new Date().toISOString(),
    });

    if (error) {
      return new Response(JSON.stringify({ error: error.message }), { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
    }

    return new Response(JSON.stringify({ success: true, action: 'checkin', message: 'Checked in successfully!' }), {
      status: 200,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  } catch (err) {
    return new Response(JSON.stringify({ error: (err as Error).message }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
});

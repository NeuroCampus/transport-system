import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

const SCHEMA = Deno.env.get('DB_SCHEMA') ?? 'transport';

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });

  try {
    const { parent_email, password } = await req.json();
    const normalizedEmail = String(parent_email || '').trim().toLowerCase();
    if (!normalizedEmail || !password) {
      return new Response(JSON.stringify({ error: 'Parent email and password are required' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    const anonKey = Deno.env.get('SUPABASE_ANON_KEY')!;

    const db = createClient(supabaseUrl, serviceKey, {
      db: { schema: SCHEMA },
      auth: { autoRefreshToken: false, persistSession: false },
    });

    const { data: studentProfile, error: profileErr } = await db
      .from('profiles')
      .select('id, name, role, route_id, phone, avatar_url, parent_email')
      .eq('role', 'student')
      .ilike('parent_email', normalizedEmail)
      .limit(1)
      .maybeSingle();

    if (profileErr || !studentProfile) {
      return new Response(JSON.stringify({ error: 'Invalid credentials' }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const { data: authUserRes, error: authUserErr } = await db.auth.admin.getUserById(studentProfile.id);
    const studentEmail = authUserRes?.user?.email;
    if (authUserErr || !studentEmail) {
      return new Response(JSON.stringify({ error: 'Linked student account not found' }), {
        status: 404,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const anonClient = createClient(supabaseUrl, anonKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });
    const { data: signInData, error: signInErr } = await anonClient.auth.signInWithPassword({
      email: studentEmail,
      password: String(password),
    });

    if (signInErr || !signInData.session) {
      return new Response(JSON.stringify({ error: 'Invalid credentials' }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    return new Response(
      JSON.stringify({
        session: signInData.session,
        profile: {
          ...studentProfile,
          email: studentEmail,
        },
      }),
      {
        status: 200,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      }
    );
  } catch (err) {
    return new Response(JSON.stringify({ error: String(err) }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
});

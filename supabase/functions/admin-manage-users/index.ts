import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

const SCHEMA = Deno.env.get('DB_SCHEMA') ?? 'transport';

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });

  try {
    const authHeader = req.headers.get('Authorization');
    if (!authHeader) {
      return new Response(JSON.stringify({ error: 'Unauthorized' }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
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
      return new Response(JSON.stringify({ error: 'Unauthorized' }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const db = createClient(supabaseUrl, serviceKey, {
      db: { schema: SCHEMA },
      auth: { autoRefreshToken: false, persistSession: false },
    });

    const { data: caller } = await db.from('profiles').select('role').eq('id', user.id).single();
    if (!caller || !['admin', 'transport_head'].includes(caller.role)) {
      return new Response(JSON.stringify({ error: 'Forbidden: Admin access required' }), {
        status: 403,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const body = req.method === 'GET' ? {} : await req.json();
    const action = body.action || (req.method === 'GET' ? 'list' : 'create');

    if (action === 'list') {
      const [{ data: profiles }, { data: authData }] = await Promise.all([
        db.from('profiles').select('id, name, role, route_id, phone, parent_email, created_at').order('created_at', { ascending: false }),
        db.auth.admin.listUsers({ perPage: 500 }),
      ]);
      const emailMap = new Map<string, string>();
      for (const u of authData?.users ?? []) {
        if (u.email) emailMap.set(u.id, u.email);
      }
      const users = (profiles ?? []).map((p: any) => ({
        ...p,
        email: emailMap.get(p.id) ?? '',
      }));
      return new Response(JSON.stringify({ users }), {
        status: 200,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    if (action === 'create') {
      const { name, email, password, role, phone, route_id, parent_email } = body;
      if (!name || !email || !password || !role) {
        return new Response(JSON.stringify({ error: 'name, email, password, and role are required' }), {
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      const { data: created, error: authErr } = await db.auth.admin.createUser({
        email: String(email).trim(),
        password: String(password),
        email_confirm: true,
        user_metadata: { name, role, phone: phone || null, route_id: route_id || null },
      });
      if (authErr || !created.user) {
        return new Response(JSON.stringify({ error: authErr?.message || 'Failed to create auth user' }), {
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      const { error: profileErr } = await db.from('profiles').upsert({
        id: created.user.id,
        name: String(name).trim(),
        role,
        phone: phone || null,
        parent_email: parent_email ? String(parent_email).trim().toLowerCase() : null,
        route_id: route_id ? Number(route_id) : null,
      });
      if (profileErr) {
        return new Response(JSON.stringify({ error: profileErr.message }), {
          status: 500,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      return new Response(JSON.stringify({ success: true, id: created.user.id }), {
        status: 201,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    if (action === 'delete') {
      const { user_id } = body;
      if (!user_id) {
        return new Response(JSON.stringify({ error: 'user_id required' }), {
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }
      if (user_id === user.id) {
        return new Response(JSON.stringify({ error: 'You cannot delete your own account' }), {
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }
      const { error } = await db.auth.admin.deleteUser(user_id);
      if (error) {
        return new Response(JSON.stringify({ error: error.message }), {
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }
      return new Response(JSON.stringify({ success: true }), {
        status: 200,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    return new Response(JSON.stringify({ error: 'Invalid action' }), {
      status: 400,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  } catch (err) {
    return new Response(JSON.stringify({ error: (err as Error).message }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
});

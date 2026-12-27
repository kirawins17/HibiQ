// Deletes report pictures older than 90 days. A job in the database calls it once a day (see the pest_expire migration).
// It takes no input and can only delete what is already too old, so it needs no key.
import { createClient } from 'npm:@supabase/supabase-js@2'

const DAYS = 90
const box = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } }).storage.from('pest-images')

Deno.serve(async (req) => {
  if (req.method !== 'POST') return new Response(null, { status: 405 })
  const before = Date.now() - DAYS * 864e5
  for (;;) {
    const { data, error } = await box.list('', { limit: 100, sortBy: { column: 'created_at', order: 'asc' } })
    if (error) return new Response(null, { status: 500 })
    const old = data.filter((f) => f.created_at && Date.parse(f.created_at) < before).map((f) => f.name)
    if (!old.length) return new Response(null, { status: 204 })
    const gone = await box.remove(old)
    if (gone.error || !gone.data?.length) return new Response(null, { status: 500 })
  }
})

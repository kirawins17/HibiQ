import { createClient } from 'npm:@supabase/supabase-js@2'
import type { Db } from './pest.ts'

export const secret = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
const sb = createClient(Deno.env.get('SUPABASE_URL')!, secret, { auth: { persistSession: false } })

export const db: Db = {
  async submit(id, keyHash, net, p) {
    const { data, error } = await sb.rpc('pest_submit', { p_report_id: id, p_key_hash: keyHash, p_net: net, p })
    if (error) throw new Error(error.message)
    return data as string
  },
  async image(report, bytes, type, ext) {
    const path = `${report}.${ext}`
    const up = await sb.storage.from('pest-images').upload(path, bytes, { contentType: type })
    if (up.error) return false
    return !(await sb.from('pest_reports').update({ image_path: path }).eq('id', report)).error
  },
  async mine(id, keyHash) {
    const { data, error } = await sb.rpc('pest_mine', { p_report_id: id, p_key_hash: keyHash })
    if (error) throw new Error(error.message)
    return data as unknown[]
  },
}

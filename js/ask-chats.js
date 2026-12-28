// S-60: where the league bot's chats are kept (ask_chats, 0154). Each person only ever
// sees their own rows. openAsk() takes anything with these five methods, so the preview
// page can pass one that lives in memory. Every method throws if the database says no.

import { db } from './auth.js';

const ok = ({ data, error }) => { if (error) throw error; return data; };
const table = async () => (await db()).from('ask_chats');

export const chatStore = {
  list: async () => ok(await (await table()).select('id,title,updated_at').order('updated_at', { ascending: false }).limit(50)),
  load: async id => ok(await (await table()).select('messages').eq('id', id).maybeSingle())?.messages ?? null,
  save: async ({ id, title, messages }) => ok(await (await table()).upsert({ id, title, messages })),
  rename: async (id, title) => ok(await (await table()).update({ title }).eq('id', id)),
  remove: async id => ok(await (await table()).delete().eq('id', id)),
};

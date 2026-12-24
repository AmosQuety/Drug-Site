// A tiny stand-in for supabase-js, enough for the API tests. Each query is
// recorded so tests can check which table, filters and client were used.
export function makeFakeSupabase({ users = {}, tableData = {}, rpcData = {}, failWrites = null } = {}) {
  const calls = [];
  const userUpdates = [];

  const makeQuery = (clientName, table) => {
    const q = { clientName, table, op: 'select', filters: [], payload: null };
    calls.push(q);
    const result = () => {
      if (failWrites && q.op !== 'select' && failWrites(q)) {
        return { data: null, error: { code: '42501', message: 'new row violates row-level security policy' } };
      }
      if (q.op === 'insert') return { data: [].concat(q.payload).map((r, i) => ({ id: `new-${i}`, ...r })), error: null };
      let rows = (tableData[table] || []).slice();
      for (const [col, val, kind] of q.filters) {
        rows = rows.filter((r) => (kind === 'in' ? val.includes(r[col]) : r[col] === val));
      }
      if (q.op === 'update') rows = rows.map((r) => ({ ...r, ...q.payload }));
      return { data: rows, error: null, count: rows.length };
    };
    const builder = {
      select() { return builder; },
      insert(p) { q.op = 'insert'; q.payload = p; return builder; },
      update(p) { q.op = 'update'; q.payload = p; return builder; },
      delete() { q.op = 'delete'; return builder; },
      eq(col, val) { q.filters.push([col, val, 'eq']); return builder; },
      in(col, val) { q.filters.push([col, val, 'in']); return builder; },
      order() { return builder; },
      limit() { return builder; },
      then(resolve, reject) { return Promise.resolve(result()).then(resolve, reject); },
    };
    return builder;
  };

  const createClient = (url, key, options = {}) => {
    const authHeader = options.global?.headers?.Authorization;
    const clientName = authHeader ? `user:${authHeader.slice(7)}` : key === 'service' ? 'admin' : 'anon';
    return {
      from: (table) => makeQuery(clientName, table),
      rpc: async (fn, args) => {
        calls.push({ clientName, rpc: fn, args });
        return { data: rpcData[fn] || [], error: null };
      },
      auth: {
        getUser: async (token) => (users[token] ? { data: { user: users[token] }, error: null } : { data: { user: null }, error: { message: 'bad' } }),
        admin: {
          listUsers: async ({ page }) => ({ data: { users: page === 1 ? Object.values(users) : [] }, error: null }),
          getUserById: async (id) => {
            const u = Object.values(users).find((x) => x.id === id);
            return u ? { data: { user: u }, error: null } : { data: { user: null }, error: { message: 'not found' } };
          },
          updateUserById: async (id, attrs) => {
            userUpdates.push({ id, attrs });
            return { data: { user: { id, ...attrs } }, error: null };
          },
        },
      },
    };
  };

  return { createClient, calls, userUpdates };
}

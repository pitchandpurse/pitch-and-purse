exports.handler = async function (event) {
  const SUPABASE_URL = process.env.SUPABASE_URL;
  const SUPABASE_SERVICE_KEY = process.env.SUPABASE_SERVICE_KEY;
  const SUPABASE_ANON_KEY = process.env.SUPABASE_ANON_KEY;
  const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD;

  const { table, method, match, prefer } = event.queryStringParameters || {};

  if (!table) {
    return { statusCode: 400, body: JSON.stringify({ error: 'Missing table parameter' }) };
  }

  const httpMethod = (method || 'GET').toUpperCase();
  const isWrite = ['POST', 'PATCH', 'DELETE'].includes(httpMethod);

  // Require password for any write
  if (isWrite) {
    const authHeader = event.headers['x-admin-password'] || event.headers['X-Admin-Password'];
    if (!ADMIN_PASSWORD || authHeader !== ADMIN_PASSWORD) {
      return { statusCode: 401, body: JSON.stringify({ error: 'Unauthorized' }) };
    }
  }

  const apiKey = isWrite ? SUPABASE_SERVICE_KEY : SUPABASE_ANON_KEY;

  let url = `${SUPABASE_URL}/rest/v1/${table}`;
  if (match) url += `?${match}`;

  const headers = {
    'apikey': apiKey,
    'Authorization': `Bearer ${apiKey}`,
    'Content-Type': 'application/json',
  };

  if (prefer === 'upsert') {
    headers['Prefer'] = 'resolution=merge-duplicates,return=minimal';
  } else if (httpMethod === 'POST') {
    headers['Prefer'] = 'return=representation';
  } else if (httpMethod === 'PATCH') {
    headers['Prefer'] = 'return=minimal';
  }

  const fetchOptions = { method: httpMethod, headers };
  if (event.body) fetchOptions.body = event.body;

  const response = await fetch(url, fetchOptions);
  const text = await response.text();

  return {
    statusCode: response.status,
    headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' },
    body: text,
  };
};

export function ok(res, data) { return res.status(200).json(data); }
export function fail(res, code, error) { return res.status(code).json({ error }); }

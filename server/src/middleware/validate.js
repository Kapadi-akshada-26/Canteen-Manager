// Validates req.body / req.params / req.query against Zod schemas.
// Parsed values are put on req.valid so controllers only use clean data.
export function validate(schemas) {
  return (req, _res, next) => {
    req.valid = {};
    for (const part of ["body", "params", "query"]) {
      if (schemas[part]) {
        req.valid[part] = schemas[part].parse(req[part] ?? {});
      }
    }
    next();
  };
}

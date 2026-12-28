// Lets Node run the app's pure TypeScript for the unit tests: the app's files import each other
// without an extension (as the bundler reads them), so a relative import that is not found is
// tried again with ".ts".
export async function resolve(specifier, context, next) {
  try {
    return await next(specifier, context);
  } catch (err) {
    if (err?.code === 'ERR_MODULE_NOT_FOUND' && /^\.{1,2}\//.test(specifier) && !/\.[cm]?[jt]sx?$/.test(specifier)) return next(`${specifier}.ts`, context);
    throw err;
  }
}

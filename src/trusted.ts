type Rules = { readonly createScriptURL: (url: string) => string };
type Factory = { readonly createPolicy: (name: string, rules: Rules) => Rules };

declare global {
  interface Window {
    readonly trustedTypes?: Factory;
  }
}

/** The one address a worker may be made from: the file of the engine that the build wrote. */
export function only(allowed: string): Rules {
  return {
    createScriptURL(url) {
      if (url !== allowed) {
        throw new TypeError('This address is not a worker of this page');
      }
      return url;
    },
  };
}

/** A browser without trusted types takes the address as it is. */
export function policy(factory: Factory | undefined, rules: Rules): Rules {
  return factory?.createPolicy('shotcover', rules) ?? rules;
}

import { reportError } from './errors.js';

// In production, Vue only prints its errors, so error reports would miss them.
export default (app) => {
  // Not in the build, where an error must stop it.
  if (!import.meta.env.SSR) {
    app.config.errorHandler = reportError;
  }
};

import { parseServerEnv } from '../env'

// malkochen's own origin (BETTER_AUTH_URL), as a browser on it sends it in
// the Origin header.
export const APP_ORIGIN = new URL(parseServerEnv(process.env).BETTER_AUTH_URL).origin

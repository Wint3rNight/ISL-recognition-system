// Where the API and the model service run. A server build sets VITE_API_URL and VITE_MODEL_URL; a laptop uses localhost.
// Nothing in core/ imports React or touches the page, so a future mobile app can share it.

function base(value: string | undefined, fallback: string): string {
  return (value || fallback).replace(/\/+$/, '')
}

export const API_URL = base(import.meta.env.VITE_API_URL, 'http://localhost:8000')
export const MODEL_URL = base(import.meta.env.VITE_MODEL_URL, 'http://localhost:8001')

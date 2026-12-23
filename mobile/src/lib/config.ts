/**
 * Address of the FastAPI backend. Set EXPO_PUBLIC_API_URL in mobile/.env
 * (on a real phone use your computer's network address, e.g. http://192.168.1.20:8000,
 * because "localhost" on the phone means the phone itself).
 */
export const API_URL = process.env.EXPO_PUBLIC_API_URL ?? 'http://localhost:8000';

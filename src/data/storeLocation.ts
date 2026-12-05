export const STORE_LOCATION = {
  name: 'Gurudev Mobile Store',
  addressLines: [
    '6J6V+777 Danish Hair Cut,',
    'Chorasiya Colony Road, Opposite Radhaswami Traders,',
    'Krishna Nagar, Santoshi Nagar, Raipur,',
    'Mathpurena, Chhattisgarh – 492001, India.',
  ],
  mapsDirectionsUrl: 'https://maps.app.goo.gl/KRAp8HKRcW3hmmqU6',
} as const;

export function buildStoreGoogleMapsDirectionsUrl(): string {
  return STORE_LOCATION.mapsDirectionsUrl;
}

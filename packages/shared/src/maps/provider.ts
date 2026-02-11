export type MapProvider = {
  name: string;
  getStaticMapUrl: (params: {
    lat: number;
    lon: number;
    zoom: number;
    width: number;
    height: number;
  }) => string;
};

export const MapProviderIds = ["mapbox", "google"] as const;
import afterTheRainImg from '../assets/images/map_after_the_rain_1796976613258.jpg';
import ridgeRoadImg from '../assets/images/map_ridge_road_1796976613303.jpg';
import windValleyImg from '../assets/images/map_wind_valley_1796976612457.jpg';
import type { EventId } from './types';

export const STAGE_THUMBNAIL_BY_EVENT: Record<EventId, string> = {
  ridge_road: ridgeRoadImg,
  after_the_rain: afterTheRainImg,
  wind_valley: windValleyImg,
  katunje_ridge: ridgeRoadImg,
};

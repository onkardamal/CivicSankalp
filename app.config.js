// Merges app.json with Android Google Maps API key (set EXPO_PUBLIC_GOOGLE_MAPS_ANDROID_API_KEY for dev builds / prebuild).
const appJson = require('./app.json');

module.exports = {
  expo: {
    ...appJson.expo,
    android: {
      ...appJson.expo.android,
      config: {
        ...(appJson.expo.android?.config || {}),
        googleMaps: {
          apiKey: process.env.EXPO_PUBLIC_GOOGLE_MAPS_ANDROID_API_KEY || '',
        },
      },
    },
  },
};

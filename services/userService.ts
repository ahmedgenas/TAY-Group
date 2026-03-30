
import { User } from '../types';
import { fbAdd, fbUpdate } from './firebase';
import { sanitizeData } from './utils';

export const UserService = {
  addUser: async (user: User) => {
    const cleanData = sanitizeData(user);
    if (user.id) cleanData.id = user.id;
    return await fbAdd('users', cleanData);
  },

  updateUser: async (userId: string, data: Partial<User>) => {
    const cleanData = sanitizeData(data);
    return await fbUpdate('users', userId, cleanData);
  },

  updateUserLocation: async (userId: string, lat: number, lng: number) => {
    return await fbUpdate('users', userId, { 
      lastLocation: { lat, lng, timestamp: Date.now() } 
    });
  }
};

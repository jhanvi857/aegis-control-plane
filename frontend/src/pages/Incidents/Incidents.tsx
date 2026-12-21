import React from 'react';
import { Predictions } from '../Predictions/Predictions';

interface IncidentsProps {
  incidentId?: string;
}

export const Incidents: React.FC<IncidentsProps> = () => {
  return <Predictions />;
};

import React, { createContext, useContext, useState } from 'react';

const FilterContext = createContext(null);

export function FilterProvider({ children }) {
  const [seasonId, setSeasonId] = useState('all');
  const [categoryId, setCategoryId] = useState('all');
  const [teamId, setTeamId] = useState('all');
  const [playerId, setPlayerId] = useState('all');
  const [matchId, setMatchId] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');

  const resetFilters = () => {
    setSeasonId('all');
    setCategoryId('all');
    setTeamId('all');
    setPlayerId('all');
    setMatchId('all');
    setSearchQuery('');
  };

  return (
    <FilterContext.Provider
      value={{
        seasonId,
        setSeasonId,
        categoryId,
        setCategoryId,
        teamId,
        setTeamId,
        playerId,
        setPlayerId,
        matchId,
        setMatchId,
        searchQuery,
        setSearchQuery,
        resetFilters,
      }}
    >
      {children}
    </FilterContext.Provider>
  );
}

export function useFilters() {
  const ctx = useContext(FilterContext);
  if (!ctx) throw new Error('useFilters must be used inside FilterProvider');
  return ctx;
}


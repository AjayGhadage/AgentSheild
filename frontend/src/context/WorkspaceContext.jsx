import React, { createContext, useContext, useState, useCallback, useEffect } from 'react';
import api from '../services/api';
import { useAuth } from './AuthContext';

const WorkspaceContext = createContext(null);

export function WorkspaceProvider({ children }) {
  const { user, organization } = useAuth();
  const [agents, setAgents] = useState([]);
  const [projects, setProjects] = useState([]);
  const [selectedAgentId, setSelectedAgentId] = useState(null);
  const [selectedProjectId, setSelectedProjectId] = useState(null);
  const [contextOpen, setContextOpen] = useState(false);
  const [contextEvents, setContextEvents] = useState([]);
  const [activeTaskSteps, setActiveTaskSteps] = useState([]);
  const [pendingApprovalsCount, setPendingApprovalsCount] = useState(0);

  const refreshWorkspaceData = useCallback(async () => {
    if (!user || !organization) return;
    try {
      const [agentsRes, projectsRes, secRes] = await Promise.all([
        api.get('/agents'),
        api.get('/projects'),
        api.get('/security/overview'),
      ]);
      const agentList = agentsRes.data.data || [];
      const projectList = projectsRes.data.data || [];
      setAgents(agentList);
      setProjects(projectList);
      setPendingApprovalsCount(secRes.data.data?.summary?.pendingApprovals || 0);
      setContextEvents(secRes.data.data?.recentEvents?.slice(0, 6) || []);

      setSelectedAgentId((prev) => prev && agentList.some((a) => a.id === prev) ? prev : agentList[0]?.id || null);
      setSelectedProjectId((prev) => prev && projectList.some((p) => p.id === prev) ? prev : null);
    } catch {
      // handled gracefully when offline or unauthorized
    }
  }, [user, organization]);

  useEffect(() => {
    refreshWorkspaceData();
  }, [refreshWorkspaceData]);

  const selectedAgent = agents.find((a) => a.id === selectedAgentId) || null;
  const selectedProject = projects.find((p) => p.id === selectedProjectId) || null;

  return (
    <WorkspaceContext.Provider
      value={{
        agents,
        projects,
        selectedAgent,
        selectedProject,
        selectedAgentId,
        selectedProjectId,
        setSelectedAgentId,
        setSelectedProjectId,
        contextOpen,
        setContextOpen,
        contextEvents,
        activeTaskSteps,
        setActiveTaskSteps,
        pendingApprovalsCount,
        refreshWorkspaceData,
      }}
    >
      {children}
    </WorkspaceContext.Provider>
  );
}

export const useWorkspace = () => useContext(WorkspaceContext);

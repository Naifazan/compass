import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  Calendar,
  CheckCircle2,
  CheckSquare,
  Circle,
  Clock,
  FolderPlus,
  LogIn,
  Plus,
  RefreshCw,
  Send,
  Trash2,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import {
  createGoogleTask,
  createGoogleTaskList,
  deleteGoogleTask,
  fetchGoogleTaskLists,
  fetchGoogleTasks,
  GoogleTaskItem,
  GoogleTaskList,
  syncGrantDeadlineToGoogleTasks,
  updateGoogleTaskStatus,
} from '../services/googleTasksService';
import { PipelineItem } from '../types/ngo';
import { HelpTooltip } from './HelpTooltip';

interface GoogleTasksPanelProps {
  pipeline?: PipelineItem[];
  notify: (msg: string, type?: 'success' | 'error') => void;
}

export const GoogleTasksPanel: React.FC<GoogleTasksPanelProps> = ({ pipeline = [], notify }) => {
  const { user, getGoogleAccessToken } = useAuth();
  const [taskLists, setTaskLists] = useState<GoogleTaskList[]>([]);
  const [activeListId, setActiveListId] = useState<string>('@default');
  const [tasks, setTasks] = useState<GoogleTaskItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [syncingAll, setSyncingAll] = useState(false);
  const [syncingId, setSyncingId] = useState<string | null>(null);

  // New task form state
  const [newTaskTitle, setNewTaskTitle] = useState('');
  const [newTaskDue, setNewTaskDue] = useState('');
  const [newTaskNotes, setNewTaskNotes] = useState('');

  // New list form state
  const [isCreatingList, setIsCreatingList] = useState(false);
  const [newListName, setNewListName] = useState('');

  const [needsConsent, setNeedsConsent] = useState(false);

  const fetchTasksData = async () => {
    if (!user) return;
    setLoading(true);
    setNeedsConsent(false);
    try {
      const token = await getGoogleAccessToken(false);
      if (!token) {
        setNeedsConsent(true);
        setLoading(false);
        return;
      }

      const lists = await fetchGoogleTaskLists(token);
      setTaskLists(lists);

      const targetListId = lists.some((l) => l.id === activeListId)
        ? activeListId
        : lists[0]?.id || '@default';
      if (targetListId !== activeListId) {
        setActiveListId(targetListId);
      }

      const items = await fetchGoogleTasks(token, targetListId);
      setTasks(items);
    } catch (err: any) {
      if (err.message === 'AUTH_REQUIRED') {
        setNeedsConsent(true);
      } else {
        notify(err.message || 'Could not load Google Tasks.', 'error');
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (user) {
      fetchTasksData();
    } else {
      setTaskLists([]);
      setTasks([]);
    }
  }, [user, activeListId]);

  const handleGrantConsent = async () => {
    try {
      const token = await getGoogleAccessToken(true);
      if (!token) {
        notify('Authentication failed or permission denied.', 'error');
        return;
      }
      setNeedsConsent(false);
      await fetchTasksData();
      notify('Authorized Google Tasks access.', 'success');
    } catch {
      notify('Authentication failed or permission denied.', 'error');
    }
  };

  const handleCreateNewList = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newListName.trim()) return;
    try {
      const token = await getGoogleAccessToken(true);
      if (!token) return;
      const created = await createGoogleTaskList(token, newListName.trim());
      setTaskLists((curr) => [created, ...curr]);
      setActiveListId(created.id);
      setNewListName('');
      setIsCreatingList(false);
      notify(`Created task list "${created.title}".`, 'success');
    } catch (err: any) {
      notify(err.message || 'Failed to create task list.', 'error');
    }
  };

  const handleCreateTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTaskTitle.trim()) return;
    try {
      const token = await getGoogleAccessToken(true);
      if (!token) return;

      const created = await createGoogleTask(token, activeListId, {
        title: newTaskTitle.trim(),
        notes: newTaskNotes.trim() || undefined,
        due: newTaskDue ? new Date(newTaskDue).toISOString() : undefined,
      });

      setTasks((curr) => [created, ...curr]);
      setNewTaskTitle('');
      setNewTaskNotes('');
      setNewTaskDue('');
      notify('Google Task created successfully.', 'success');
    } catch (err: any) {
      notify(err.message || 'Failed to create Google Task.', 'error');
    }
  };

  const handleSyncPipelineItem = async (item: PipelineItem) => {
    const listTitle = taskLists.find((l) => l.id === activeListId)?.title || 'Default List';
    const confirmed = window.confirm(
      `Sync grant deadline for "${item.title}" (${item.deadlineLabel}) to your Google Tasks list "${listTitle}"?`
    );
    if (!confirmed) return;

    setSyncingId(item.id);
    try {
      const token = await getGoogleAccessToken(true);
      if (!token) {
        setNeedsConsent(true);
        return;
      }
      const created = await syncGrantDeadlineToGoogleTasks(token, activeListId, item);
      setTasks((curr) => [created, ...curr]);
      notify(`Synced deadline for "${item.title.slice(0, 35)}" to Google Tasks!`, 'success');
    } catch (err: any) {
      notify(err.message || 'Failed to sync deadline to Google Tasks.', 'error');
    } finally {
      setSyncingId(null);
    }
  };

  const handleBulkSyncPipeline = async () => {
    if (pipeline.length === 0) {
      notify('No grants currently in your pipeline to sync.', 'error');
      return;
    }
    const listTitle = taskLists.find((l) => l.id === activeListId)?.title || 'Default List';
    const confirmed = window.confirm(
      `Sync ${pipeline.length} grant deadline(s) from your pipeline to Google Tasks list "${listTitle}"?`
    );
    if (!confirmed) return;

    setSyncingAll(true);
    try {
      const token = await getGoogleAccessToken(true);
      if (!token) {
        setNeedsConsent(true);
        return;
      }
      let successCount = 0;
      for (const item of pipeline) {
        try {
          const created = await syncGrantDeadlineToGoogleTasks(token, activeListId, item);
          setTasks((curr) => [created, ...curr]);
          successCount++;
        } catch {
          // Continue with next item
        }
      }
      notify(`Successfully synced ${successCount} grant deadlines to Google Tasks!`, 'success');
    } catch (err: any) {
      notify(err.message || 'Bulk sync failed.', 'error');
    } finally {
      setSyncingAll(false);
    }
  };

  const handleToggleComplete = async (task: GoogleTaskItem) => {
    const nextStatus = task.status === 'completed' ? 'needsAction' : 'completed';
    const confirmed = window.confirm(
      `Mark Google Task "${task.title}" as ${nextStatus === 'completed' ? 'Completed' : 'Pending'}?`
    );
    if (!confirmed) return;

    try {
      const token = await getGoogleAccessToken(true);
      if (!token) return;

      const updated = await updateGoogleTaskStatus(token, activeListId, task.id, nextStatus);
      setTasks((curr) => curr.map((t) => (t.id === task.id ? updated : t)));
      notify(`Task updated to ${nextStatus === 'completed' ? 'completed' : 'pending'}.`, 'success');
    } catch (err: any) {
      notify(err.message || 'Failed to update task status.', 'error');
    }
  };

  const handleDeleteTask = async (task: GoogleTaskItem) => {
    const confirmed = window.confirm(`Delete Google Task "${task.title}"? This cannot be undone.`);
    if (!confirmed) return;

    try {
      const token = await getGoogleAccessToken(true);
      if (!token) return;

      await deleteGoogleTask(token, activeListId, task.id);
      setTasks((curr) => curr.filter((t) => t.id !== task.id));
      notify('Google Task deleted.', 'success');
    } catch (err: any) {
      notify(err.message || 'Failed to delete Google Task.', 'error');
    }
  };

  if (!user) {
    return (
      <div className="bg-white border border-slate-200 rounded-lg p-6 text-center space-y-3">
        <CheckSquare className="w-8 h-8 text-emerald-800 mx-auto" />
        <h3 className="text-base font-bold text-slate-900">Google Tasks Pipeline Sync</h3>
        <p className="text-xs text-slate-600 max-w-md mx-auto">
          Sign in with Google to sync your grant deadlines, proposal milestones, and compliance
          checklists directly to your personal Google Tasks lists.
        </p>
      </div>
    );
  }

  if (needsConsent) {
    return (
      <div className="bg-white border border-slate-200 rounded-lg p-6 text-center space-y-4">
        <AlertCircle className="w-8 h-8 text-amber-600 mx-auto" />
        <h3 className="text-base font-bold text-slate-900">Google Tasks Authorization Required</h3>
        <p className="text-xs text-slate-600 max-w-md mx-auto">
          GrantCompass requires permission to read and manage your Google Tasks to sync grant
          pipeline deadlines and deliverables.
        </p>
        <button
          type="button"
          onClick={handleGrantConsent}
          className="px-4 py-2 text-xs font-semibold text-white bg-emerald-800 rounded-md hover:bg-emerald-900 inline-flex items-center gap-1.5"
        >
          <LogIn className="w-3.5 h-3.5" /> Authorize Google Tasks
        </button>
      </div>
    );
  }

  return (
    <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-5">
      {/* Header & List Selector */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
        <div>
          <h2 className="text-base font-bold text-slate-900 inline-flex items-center gap-2">
            <CheckSquare className="w-4 h-4 text-emerald-800" /> Google Tasks Pipeline Deadline Sync
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Sync grant opportunity deadlines and proposal milestones directly to your personal Google Tasks lists.
          </p>
        </div>

        <div className="flex items-center gap-2">
          {taskLists.length > 0 && (
            <select
              value={activeListId}
              onChange={(e) => setActiveListId(e.target.value)}
              className="px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded focus:outline-none focus:border-emerald-700"
            >
              {taskLists.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.title}
                </option>
              ))}
            </select>
          )}

          <button
            type="button"
            onClick={() => setIsCreatingList(!isCreatingList)}
            title="Create new Google Task list"
            className="px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded hover:bg-slate-50 inline-flex items-center gap-1"
          >
            <FolderPlus className="w-3.5 h-3.5" /> New List
          </button>

          <button
            type="button"
            onClick={fetchTasksData}
            disabled={loading}
            title="Refresh tasks"
            className="p-1.5 text-slate-600 hover:text-slate-900 border border-slate-200 rounded bg-white hover:bg-slate-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* New List Form */}
      {isCreatingList && (
        <form
          onSubmit={handleCreateNewList}
          className="p-3 bg-slate-50 border border-slate-200 rounded-md flex items-center gap-2 text-xs"
        >
          <input
            type="text"
            value={newListName}
            onChange={(e) => setNewListName(e.target.value)}
            placeholder="New list name (e.g., USAID Grant Deadlines)"
            className="flex-1 px-2.5 py-1.5 bg-white border border-slate-300 rounded focus:outline-none focus:border-emerald-700"
          />
          <button
            type="submit"
            disabled={!newListName.trim()}
            className="px-3 py-1.5 font-semibold text-white bg-emerald-800 rounded hover:bg-emerald-900 disabled:opacity-50"
          >
            Save List
          </button>
          <button
            type="button"
            onClick={() => setIsCreatingList(false)}
            className="px-2.5 py-1.5 font-medium text-slate-600 bg-white border border-slate-200 rounded hover:bg-slate-50"
          >
            Cancel
          </button>
        </form>
      )}

      {/* Pipeline Quick-Sync Strip */}
      <div className="bg-slate-50 border border-slate-200 rounded-md p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
              <Calendar className="w-3.5 h-3.5 text-emerald-700" />
              Sync Saved Pipeline Deadlines to Google Tasks
              <HelpTooltip
                label="Pipeline Deadlines Sync"
                text="One-click push of grant deadlines, donor names, and award ranges from your pipeline to your Google Tasks account with due dates."
              />
            </h3>
            <p className="text-[11px] text-slate-500 mt-0.5">
              {pipeline.length} {pipeline.length === 1 ? 'grant' : 'grants'} in pipeline available to sync with Google Tasks.
            </p>
          </div>

          {pipeline.length > 0 && (
            <button
              type="button"
              onClick={handleBulkSyncPipeline}
              disabled={syncingAll || loading}
              className="px-3 py-1.5 text-xs font-semibold text-white bg-emerald-800 hover:bg-emerald-900 rounded inline-flex items-center gap-1.5 disabled:opacity-50 shadow-xs"
            >
              <Send className="w-3 h-3" />
              {syncingAll ? 'Syncing All...' : 'Sync All Pipeline Deadlines'}
            </button>
          )}
        </div>

        {pipeline.length === 0 ? (
          <p className="text-xs text-slate-500 italic py-1">
            Your grant pipeline is empty. Add grants from Search to sync their submission deadlines here.
          </p>
        ) : (
          <div className="divide-y divide-slate-200 border border-slate-200 rounded bg-white max-h-48 overflow-y-auto">
            {pipeline.map((item) => {
              const isSyncingThis = syncingId === item.id;
              const hasTaskMatch = tasks.some(
                (t) => t.title.includes(item.title) || t.title.includes(item.funderName)
              );

              return (
                <div
                  key={item.id}
                  className="p-2.5 flex items-center justify-between gap-3 text-xs hover:bg-slate-50/70"
                >
                  <div className="min-w-0 flex-1">
                    <div className="font-semibold text-slate-900 truncate">{item.title}</div>
                    <div className="text-[11px] text-slate-500 flex items-center gap-2 mt-0.5">
                      <span>{item.funderName}</span>
                      <span>·</span>
                      <span className="font-mono tabular-nums text-slate-700 inline-flex items-center gap-1">
                        <Clock className="w-3 h-3 text-slate-400" /> {item.deadlineLabel}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    {hasTaskMatch && (
                      <span className="text-[10px] font-semibold text-emerald-800 bg-emerald-50 px-2 py-0.5 rounded border border-emerald-200">
                        Synced
                      </span>
                    )}
                    <button
                      type="button"
                      onClick={() => handleSyncPipelineItem(item)}
                      disabled={isSyncingThis || loading}
                      className="px-2.5 py-1 text-[11px] font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded inline-flex items-center gap-1 disabled:opacity-50"
                    >
                      <Plus className="w-3 h-3" />
                      {isSyncingThis ? 'Syncing...' : 'Sync Deadline'}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Manual Task Creator */}
      <form onSubmit={handleCreateTask} className="grid grid-cols-1 md:grid-cols-12 gap-2.5 items-end">
        <div className="md:col-span-5 space-y-1">
          <label className="text-[11px] font-semibold text-slate-700">Custom Task / Deliverable</label>
          <input
            type="text"
            value={newTaskTitle}
            onChange={(e) => setNewTaskTitle(e.target.value)}
            placeholder="e.g. Complete budget justification & audit review"
            className="w-full px-2.5 py-2 text-xs border border-slate-200 rounded focus:outline-none focus:border-emerald-700"
          />
        </div>
        <div className="md:col-span-3 space-y-1">
          <label className="text-[11px] font-semibold text-slate-700">Due Date (Optional)</label>
          <input
            type="date"
            value={newTaskDue}
            onChange={(e) => setNewTaskDue(e.target.value)}
            className="w-full px-2.5 py-2 text-xs border border-slate-200 rounded focus:outline-none focus:border-emerald-700"
          />
        </div>
        <div className="md:col-span-2 space-y-1">
          <label className="text-[11px] font-semibold text-slate-700">Notes (Optional)</label>
          <input
            type="text"
            value={newTaskNotes}
            onChange={(e) => setNewTaskNotes(e.target.value)}
            placeholder="Details..."
            className="w-full px-2.5 py-2 text-xs border border-slate-200 rounded focus:outline-none focus:border-emerald-700"
          />
        </div>
        <button
          type="submit"
          disabled={!newTaskTitle.trim() || loading}
          className="md:col-span-2 px-3 py-2 text-xs font-semibold text-white bg-slate-900 rounded hover:bg-slate-800 disabled:opacity-50 inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
        >
          <Plus className="w-3.5 h-3.5" /> Add Task
        </button>
      </form>

      {/* Current Tasks List */}
      <div>
        <div className="flex items-center justify-between text-xs text-slate-500 mb-2">
          <span className="font-semibold text-slate-700">
            Tasks in "{taskLists.find((l) => l.id === activeListId)?.title || 'Current List'}"
          </span>
          <span className="font-mono tabular-nums">
            {tasks.filter((t) => t.status === 'completed').length}/{tasks.length} Completed
          </span>
        </div>

        {tasks.length === 0 ? (
          <p className="text-xs text-slate-500 py-6 text-center border border-dashed border-slate-200 rounded-md">
            No tasks found in this Google Tasks list. Use the buttons above to sync grant deadlines or add deliverables.
          </p>
        ) : (
          <div className="divide-y divide-slate-100 border border-slate-200 rounded-md">
            {tasks.map((task) => {
              const isCompleted = task.status === 'completed';
              return (
                <div
                  key={task.id}
                  className={`p-3.5 flex items-start justify-between gap-3 bg-white ${
                    isCompleted ? 'bg-slate-50/60' : ''
                  }`}
                >
                  <div className="flex items-start gap-3 max-w-2xl">
                    <button
                      type="button"
                      onClick={() => handleToggleComplete(task)}
                      className="mt-0.5 text-slate-400 hover:text-emerald-700 shrink-0"
                      title={isCompleted ? 'Mark as pending' : 'Mark as completed'}
                    >
                      {isCompleted ? (
                        <CheckCircle2 className="w-4 h-4 text-emerald-700 fill-emerald-50" />
                      ) : (
                        <Circle className="w-4 h-4" />
                      )}
                    </button>
                    <div className="space-y-1">
                      <div
                        className={`text-xs font-semibold ${
                          isCompleted ? 'line-through text-slate-400' : 'text-slate-900'
                        }`}
                      >
                        {task.title}
                      </div>
                      {task.notes && (
                        <p className="text-[11px] text-slate-600 leading-relaxed whitespace-pre-line">
                          {task.notes}
                        </p>
                      )}
                      {task.due && (
                        <div className="text-[10px] font-mono text-slate-500 inline-flex items-center gap-1">
                          <Calendar className="w-3 h-3 text-slate-400" />
                          Due: {new Date(task.due).toLocaleDateString()}
                        </div>
                      )}
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => handleDeleteTask(task)}
                    title="Delete task"
                    className="p-1 text-slate-400 hover:text-red-700 rounded hover:bg-red-50 transition-colors shrink-0"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};

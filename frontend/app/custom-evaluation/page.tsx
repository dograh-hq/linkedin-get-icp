/**
 * Custom Use Case Evaluation Page
 * Allows users to define custom evaluation criteria for LinkedIn profile processing
 */

'use client';

import { useState, useEffect, useRef } from 'react';
import Link from 'next/link';

// LocalStorage job tracking types
type StoredJob = {
  jobId: string;
  timestamp: number;
  type: 'post' | 'manual' | 'custom';
  inputPreview: string;
  status: 'processing' | 'completed' | 'failed';
};

const JOBS_STORAGE_KEY = 'linkedin_profiling_jobs';

// Helper functions for job history
const saveJob = (job: StoredJob) => {
  if (typeof window === 'undefined') return;
  const jobs = getJobs();
  jobs.unshift(job);
  if (jobs.length > 50) jobs.pop();
  localStorage.setItem(JOBS_STORAGE_KEY, JSON.stringify(jobs));
};

const getJobs = (): StoredJob[] => {
  if (typeof window === 'undefined') return [];
  const stored = localStorage.getItem(JOBS_STORAGE_KEY);
  return stored ? JSON.parse(stored) : [];
};

const clearJobs = () => {
  if (typeof window === 'undefined') return;
  localStorage.removeItem(JOBS_STORAGE_KEY);
};

const updateJobStatus = (jobId: string, status: 'processing' | 'completed' | 'failed') => {
  if (typeof window === 'undefined') return;
  const jobs = getJobs();
  const job = jobs.find(j => j.jobId === jobId);
  if (job) {
    job.status = status;
    localStorage.setItem(JOBS_STORAGE_KEY, JSON.stringify(jobs));
  }
};

// Type definitions
type Lead = {
  urn: string;
  name: string;
  company_name: string;
  company_website: string;
  email: string;
  phone: string;  // Phone number from profile data
  country: string;  // Country from addressCountryOnly
  current_job_location: string;  // Job location from jobLocation
  title: string;
  profile_url: string;
  icp_fit_strength: string;
  reason: string;
  validation_judgement: string;
  validation_reason: string;
  profile_summary: string;
  company_summary: string;
  followers: number;  // Followers count
  connections: number;  // Connections count
};

type SkippedProfile = {
  urn: string;
  name: string;
  reason: string;
  profile_url: string;
};

type JobStatus = {
  job_id: string;
  status: 'processing' | 'completed' | 'failed';
  progress: {
    current: number;
    total: number;
    message: string;
  };
  results: Lead[];
  skipped_profiles: SkippedProfile[];
  error?: string;
};

export default function CustomEvaluation() {
  // Track if component has mounted (prevents hydration mismatches)
  const [mounted, setMounted] = useState(false);

  // Input type selection (post vs manual profiles)
  const [inputType, setInputType] = useState<'post' | 'manual'>('post');

  // Post URL input
  const [postUrl, setPostUrl] = useState('');

  // Manual profile URLs input
  const [profileUrls, setProfileUrls] = useState('');

  // Custom criteria fields
  const [useCaseDescription, setUseCaseDescription] = useState('');
  const [targetRoles, setTargetRoles] = useState('');
  const [targetIndustries, setTargetIndustries] = useState('');
  const [companySize, setCompanySize] = useState('');
  const [additionalRequirements, setAdditionalRequirements] = useState('');

  // Processing state
  const [isProcessing, setIsProcessing] = useState(false);
  const [jobId, setJobId] = useState<string | null>(null);
  const [jobStatus, setJobStatus] = useState<JobStatus | null>(null);
  const [leads, setLeads] = useState<Lead[]>([]);
  const [skippedProfiles, setSkippedProfiles] = useState<SkippedProfile[]>([]);
  const [error, setError] = useState('');

  // Bypass 100-profile limit state (for manual profiles only)
  const [bypassLimit, setBypassLimit] = useState(false);
  const [bypassPassword, setBypassPassword] = useState('');

  // Job history sidebar state
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [jobHistory, setJobHistory] = useState<StoredJob[]>([]);

  // Manual job ID input state
  const [manualJobId, setManualJobId] = useState('');

  const pollingIntervalRef = useRef<NodeJS.Timeout | null>(null);

  // Set mounted to true after first render (client-side only)
  useEffect(() => {
    setMounted(true);
    setJobHistory(getJobs());
  }, []);

  // Cleanup polling on unmount
  useEffect(() => {
    return () => {
      if (pollingIntervalRef.current) {
        clearInterval(pollingIntervalRef.current);
      }
    };
  }, []);

  // Poll job status (returns the status for use in loadJobById)
  const pollJobStatus = async (jid: string): Promise<JobStatus | null> => {
    try {
      const apiKey = sessionStorage.getItem('apiKey');
      const response = await fetch(`/api/job-status/${jid}`, {
        headers: {
          'X-API-Key': apiKey || ''
        }
      });
      if (!response.ok) {
        throw new Error('Failed to fetch job status');
      }

      const data: JobStatus = await response.json();
      setJobStatus(data);

      // Update leads incrementally as results arrive
      if (data.results && data.results.length > 0) {
        setLeads(data.results);
      }

      // Update skipped profiles if any
      if (data.skipped_profiles && data.skipped_profiles.length > 0) {
        setSkippedProfiles(data.skipped_profiles);
      }

      // Stop polling if job completed or failed
      if (data.status === 'completed') {
        setLeads(data.results);
        setSkippedProfiles(data.skipped_profiles || []);
        setIsProcessing(false);
        updateJobStatus(jid, 'completed');
        setJobHistory(getJobs());
        if (pollingIntervalRef.current) {
          clearInterval(pollingIntervalRef.current);
          pollingIntervalRef.current = null;
        }
      } else if (data.status === 'failed') {
        setError(data.error || 'Job failed');
        setIsProcessing(false);
        updateJobStatus(jid, 'failed');
        setJobHistory(getJobs());
        if (pollingIntervalRef.current) {
          clearInterval(pollingIntervalRef.current);
          pollingIntervalRef.current = null;
        }
      }
      
      return data;
    } catch (err) {
      console.error('Polling error:', err);
      return null;
    }
  };

  // Load job by manual ID input
  const loadJobById = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualJobId.trim()) return;

    // Check if user is authenticated
    const apiKey = sessionStorage.getItem('apiKey');
    if (!apiKey) {
      setError('Authentication required. Please log in again.');
      window.location.href = '/login';
      return;
    }

    setError('');
    setIsProcessing(true);
    setLeads([]);
    setSkippedProfiles([]);
    setJobStatus(null);
    setJobId(manualJobId.trim());

    if (pollingIntervalRef.current) {
      clearInterval(pollingIntervalRef.current);
      pollingIntervalRef.current = null;
    }

    try {
      const data = await pollJobStatus(manualJobId.trim());

      if (!data) {
        throw new Error('Failed to fetch job status. Please try logging in again.');
      }

      if (data.status === 'processing') {
        pollingIntervalRef.current = setInterval(() => {
          pollJobStatus(manualJobId.trim());
        }, 20000);
      } else {
        setIsProcessing(false);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load job');
      setIsProcessing(false);
    }
  };

  // Resume job from history
  const resumeJob = async (job: StoredJob) => {
    setError('');
    setIsProcessing(true);
    setLeads([]);
    setSkippedProfiles([]);
    setJobStatus(null);
    setJobId(job.jobId);

    if (pollingIntervalRef.current) {
      clearInterval(pollingIntervalRef.current);
      pollingIntervalRef.current = null;
    }

    try {
      const data = await pollJobStatus(job.jobId);

      if (!data) {
        throw new Error('Failed to fetch job status');
      }

      if (data.status === 'processing') {
        pollingIntervalRef.current = setInterval(() => {
          pollJobStatus(job.jobId);
        }, 20000);
      } else {
        setIsProcessing(false);
      }

      setSidebarOpen(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to resume job');
      setIsProcessing(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setIsProcessing(true);
    setLeads([]);
    setSkippedProfiles([]);
    setJobStatus(null);
    setJobId(null);

    // Clear any existing polling
    if (pollingIntervalRef.current) {
      clearInterval(pollingIntervalRef.current);
      pollingIntervalRef.current = null;
    }

    try {
      // Get API key from session storage
      const apiKey = sessionStorage.getItem('apiKey');

      // Build custom criteria object (send undefined for empty optional fields, they'll be omitted from JSON)
      const customCriteria: any = {
        use_case_description: useCaseDescription
      };

      // Only include optional fields if they have values
      if (targetRoles && targetRoles.trim()) {
        customCriteria.target_roles = targetRoles.trim();
      }
      if (targetIndustries && targetIndustries.trim()) {
        customCriteria.target_industries = targetIndustries.trim();
      }
      if (companySize && companySize.trim()) {
        customCriteria.company_size = companySize.trim();
      }
      if (additionalRequirements && additionalRequirements.trim()) {
        customCriteria.additional_requirements = additionalRequirements.trim();
      }

      // Choose endpoint based on input type
      const endpoint = inputType === 'post'
        ? '/api/process-post-custom'
        : '/api/process-manual-profiles-custom';

      // Build request body based on input type
      let requestBody: any;

      if (inputType === 'post') {
        requestBody = {
          post_url: postUrl,
          custom_criteria: customCriteria
        };
      } else {
        // Manual profiles
        const urls = profileUrls.split('\n').map(url => url.trim()).filter(url => url);

        // Validate 100-profile limit for manual input
        if (urls.length > 100 && !bypassLimit) {
          throw new Error('Maximum 100 profiles allowed per batch. Enable bypass below if needed.');
        }

        // If bypass enabled, require password
        if (bypassLimit && !bypassPassword.trim()) {
          throw new Error('Password required to bypass 100-profile limit');
        }

        requestBody = {
          profile_urls: urls,
          custom_criteria: customCriteria
        };

        // Include bypass parameters if enabled
        if (bypassLimit) {
          requestBody.bypass_limit = true;
          requestBody.bypass_password = bypassPassword;
        }
      }

      // Start the job
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-API-Key': apiKey || ''
        },
        body: JSON.stringify(requestBody)
      });

      if (!response.ok) {
        throw new Error('Failed to start processing');
      }

      const data = await response.json();

      if (data.job_id) {
        setJobId(data.job_id);

        // Save job to localStorage with preview based on input type
        let inputPreview = '';
        if (inputType === 'post') {
          inputPreview = postUrl.length > 50 ? postUrl.substring(0, 50) + '...' : postUrl;
        } else {
          const urls = profileUrls.split('\n').map(url => url.trim()).filter(url => url);
          inputPreview = `${urls.length} profiles (custom)`;
        }
        
        saveJob({
          jobId: data.job_id,
          timestamp: Date.now(),
          type: 'custom',
          inputPreview: inputPreview,
          status: 'processing'
        });
        setJobHistory(getJobs());

        // Start polling every 20 seconds
        pollingIntervalRef.current = setInterval(() => {
          pollJobStatus(data.job_id);
        }, 20000);

        // Poll immediately once
        pollJobStatus(data.job_id);
      } else {
        throw new Error('No job ID returned from server');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'An error occurred');
      setIsProcessing(false);
    }
  };

  // Return null on server-side and first client render to prevent hydration mismatch
  if (!mounted) {
    return null;
  }

  return (
    <>
      {/* Sidebar Toggle Button */}
      <button
        onClick={() => setSidebarOpen(!sidebarOpen)}
        style={{
          position: 'fixed',
          left: sidebarOpen ? '320px' : '0',
          top: '20px',
          zIndex: 1001,
          padding: '10px 15px',
          backgroundColor: '#0066cc',
          color: 'white',
          border: 'none',
          borderRadius: sidebarOpen ? '0 6px 6px 0' : '0 6px 6px 0',
          cursor: 'pointer',
          fontSize: '18px',
          transition: 'left 0.3s ease',
          fontWeight: 'bold',
          boxShadow: '2px 2px 8px rgba(0,0,0,0.2)'
        }}
        title={sidebarOpen ? 'Close job history' : 'Open job history'}
      >
        {sidebarOpen ? '←' : '📋'}
      </button>

      {/* Job History Sidebar */}
      <div
        style={{
          position: 'fixed',
          left: sidebarOpen ? '0' : '-320px',
          top: '0',
          width: '320px',
          height: '100vh',
          backgroundColor: '#f5f5f5',
          borderRight: '1px solid #ddd',
          boxShadow: '2px 0 10px rgba(0,0,0,0.1)',
          transition: 'left 0.3s ease',
          zIndex: 1000,
          overflowY: 'auto',
          padding: '20px'
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '20px' }}>
          <h3 style={{ fontSize: '18px', fontWeight: '600', margin: 0 }}>Job History</h3>
          {jobHistory.length > 0 && (
            <button
              onClick={() => {
                clearJobs();
                setJobHistory([]);
              }}
              style={{
                padding: '4px 8px',
                fontSize: '12px',
                backgroundColor: '#dc3545',
                color: 'white',
                border: 'none',
                borderRadius: '4px',
                cursor: 'pointer'
              }}
              title="Clear all job history"
            >
              Clear
            </button>
          )}
        </div>

        {jobHistory.length === 0 ? (
          <div style={{ color: '#666', fontSize: '14px', textAlign: 'center', marginTop: '40px' }}>
            No jobs yet. Start processing to see history here.
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
            {jobHistory
              .filter(job => job.type === 'custom')
              .map((job) => (
                <div
                  key={job.jobId}
                  onClick={() => resumeJob(job)}
                  style={{
                    padding: '12px',
                    backgroundColor: 'white',
                    border: '1px solid #ddd',
                    borderRadius: '6px',
                    cursor: 'pointer',
                    transition: 'all 0.2s',
                    boxShadow: '0 1px 3px rgba(0,0,0,0.05)'
                  }}
                  onMouseEnter={(e) => {
                    e.currentTarget.style.borderColor = '#0066cc';
                    e.currentTarget.style.boxShadow = '0 2px 8px rgba(0,102,204,0.2)';
                  }}
                  onMouseLeave={(e) => {
                    e.currentTarget.style.borderColor = '#ddd';
                    e.currentTarget.style.boxShadow = '0 1px 3px rgba(0,0,0,0.05)';
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '6px' }}>
                    <div style={{ fontSize: '11px', color: '#666' }}>
                      {new Date(job.timestamp).toLocaleString()}
                    </div>
                    <span
                      style={{
                        fontSize: '11px',
                        padding: '2px 6px',
                        borderRadius: '10px',
                        backgroundColor: job.status === 'completed' ? '#d4edda' :
                                       job.status === 'processing' ? '#fff3cd' : '#f8d7da',
                        color: job.status === 'completed' ? '#155724' :
                               job.status === 'processing' ? '#856404' : '#721c24',
                        fontWeight: '500'
                      }}
                    >
                      {job.status}
                    </span>
                  </div>
                  <div style={{ fontSize: '12px', color: '#333', wordBreak: 'break-all' }}>
                    {job.inputPreview}
                  </div>
                  <div style={{ fontSize: '10px', color: '#999', marginTop: '6px' }}>
                    Job ID: {job.jobId.substring(0, 8)}...
                  </div>
                </div>
              ))}
          </div>
        )}
      </div>

      <div style={{ padding: '40px', maxWidth: '1400px', margin: '0 auto', fontFamily: 'system-ui, sans-serif' }}>
        {/* Navigation */}
      <div style={{ marginBottom: '20px', display: 'flex', gap: '10px' }}>
        <Link
          href="/"
          style={{
            padding: '8px 16px',
            backgroundColor: '#f5f5f5',
            border: '1px solid #ddd',
            borderRadius: '6px',
            textDecoration: 'none',
            color: '#333',
            fontSize: '14px',
            fontWeight: '500'
          }}
        >
          ← Back to ICP Dashboard
        </Link>
        <div style={{
          padding: '8px 16px',
          backgroundColor: '#0066cc',
          border: '1px solid #0066cc',
          borderRadius: '6px',
          color: 'white',
          fontSize: '14px',
          fontWeight: '600'
        }}>
          Custom Evaluation
        </div>
      </div>

      <h1 style={{ fontSize: '32px', fontWeight: 'bold', marginBottom: '10px' }}>
        Custom Use Case Evaluation
      </h1>
      <p style={{ color: '#666', marginBottom: '20px', fontSize: '16px' }}>
        Define your own evaluation criteria to scan LinkedIn profiles
      </p>

      {/* Load Results by Job ID */}
      <div style={{
        marginBottom: '30px',
        padding: '16px',
        backgroundColor: '#f8f9fa',
        border: '1px solid #dee2e6',
        borderRadius: '8px'
      }}>
        <details>
          <summary style={{ cursor: 'pointer', fontWeight: '600', fontSize: '14px', marginBottom: '12px', color: '#495057' }}>
            🔍 Load Results by Job ID
          </summary>
          <form onSubmit={loadJobById} style={{ marginTop: '12px' }}>
            <div style={{ display: 'flex', gap: '10px' }}>
              <input
                type="text"
                value={manualJobId}
                onChange={(e) => setManualJobId(e.target.value)}
                placeholder="Enter Job ID (e.g., 91abfc33-10a4-4629-84ba-d27eb2f4cf55)"
                style={{
                  flex: 1,
                  padding: '10px 14px',
                  fontSize: '14px',
                  border: '1px solid #ced4da',
                  borderRadius: '6px',
                  fontFamily: 'monospace'
                }}
                disabled={isProcessing}
              />
              <button
                type="submit"
                disabled={isProcessing || !manualJobId.trim()}
                style={{
                  padding: '10px 24px',
                  fontSize: '14px',
                  fontWeight: '600',
                  backgroundColor: isProcessing || !manualJobId.trim() ? '#ccc' : '#28a745',
                  color: 'white',
                  border: 'none',
                  borderRadius: '6px',
                  cursor: isProcessing || !manualJobId.trim() ? 'not-allowed' : 'pointer'
                }}
              >
                Load Results
              </button>
            </div>
            <div style={{ marginTop: '8px', fontSize: '12px', color: '#6c757d' }}>
              💡 Paste a job ID from any previous analysis to view its results
            </div>
          </form>
        </details>
      </div>

      {/* Input Form */}
      <form onSubmit={handleSubmit} style={{ marginBottom: '40px' }}>
        {/* Custom Criteria Fields */}
        <div style={{
          backgroundColor: '#f9f9f9',
          padding: '24px',
          borderRadius: '8px',
          border: '1px solid #ddd',
          marginBottom: '24px'
        }}>
          <h3 style={{ fontSize: '18px', fontWeight: '600', marginBottom: '16px' }}>
            Evaluation Criteria
          </h3>

          {/* Use Case Description - REQUIRED */}
          <div style={{ marginBottom: '16px' }}>
            <label style={{ display: 'block', fontWeight: '500', marginBottom: '6px', fontSize: '14px' }}>
              Use Case Description *
            </label>
            <textarea
              value={useCaseDescription}
              onChange={(e) => setUseCaseDescription(e.target.value)}
              placeholder="Describe what you're looking for. Example: Find potential customers for HR analytics software"
              rows={3}
              style={{
                width: '100%',
                padding: '12px',
                fontSize: '14px',
                border: '1px solid #ddd',
                borderRadius: '6px',
                fontFamily: 'system-ui, sans-serif'
              }}
              disabled={isProcessing}
              required
            />
          </div>

          {/* Target Roles - OPTIONAL */}
          <div style={{ marginBottom: '16px' }}>
            <label style={{ display: 'block', fontWeight: '500', marginBottom: '6px', fontSize: '14px' }}>
              Target Job Titles/Roles (optional)
            </label>
            <input
              type="text"
              value={targetRoles}
              onChange={(e) => setTargetRoles(e.target.value)}
              placeholder="Example: HR Director, VP People, CHRO, Head of HR"
              style={{
                width: '100%',
                padding: '12px',
                fontSize: '14px',
                border: '1px solid #ddd',
                borderRadius: '6px'
              }}
              disabled={isProcessing}
            />
          </div>

          {/* Target Industries - OPTIONAL */}
          <div style={{ marginBottom: '16px' }}>
            <label style={{ display: 'block', fontWeight: '500', marginBottom: '6px', fontSize: '14px' }}>
              Target Industries/Sectors (optional)
            </label>
            <input
              type="text"
              value={targetIndustries}
              onChange={(e) => setTargetIndustries(e.target.value)}
              placeholder="Example: SaaS, Fintech, Healthcare, E-commerce"
              style={{
                width: '100%',
                padding: '12px',
                fontSize: '14px',
                border: '1px solid #ddd',
                borderRadius: '6px'
              }}
              disabled={isProcessing}
            />
          </div>

          {/* Company Size - OPTIONAL */}
          <div style={{ marginBottom: '16px' }}>
            <label style={{ display: 'block', fontWeight: '500', marginBottom: '6px', fontSize: '14px' }}>
              Company Size (optional)
            </label>
            <select
              value={companySize}
              onChange={(e) => setCompanySize(e.target.value)}
              style={{
                width: '100%',
                padding: '12px',
                fontSize: '14px',
                border: '1px solid #ddd',
                borderRadius: '6px',
                backgroundColor: 'white'
              }}
              disabled={isProcessing}
            >
              <option value="">Any</option>
              <option value="1-10 employees">1-10 employees</option>
              <option value="10-50 employees">10-50 employees</option>
              <option value="50-200 employees">50-200 employees</option>
              <option value="200-1000 employees">200-1000 employees</option>
              <option value="1000+ employees">1000+ employees</option>
            </select>
          </div>

          {/* Additional Requirements - OPTIONAL */}
          <div style={{ marginBottom: '0' }}>
            <label style={{ display: 'block', fontWeight: '500', marginBottom: '6px', fontSize: '14px' }}>
              Additional Requirements (optional)
            </label>
            <textarea
              value={additionalRequirements}
              onChange={(e) => setAdditionalRequirements(e.target.value)}
              placeholder="Exclusions, examples, edge cases. Example: Exclude consultants and agencies. Prefer B2B companies with venture funding."
              rows={4}
              style={{
                width: '100%',
                padding: '12px',
                fontSize: '14px',
                border: '1px solid #ddd',
                borderRadius: '6px',
                fontFamily: 'system-ui, sans-serif'
              }}
              disabled={isProcessing}
            />
          </div>
        </div>

        {/* Input Type Selection */}
        <div style={{ marginBottom: '20px' }}>
          <h3 style={{ fontSize: '18px', fontWeight: '600', marginBottom: '12px' }}>
            Profile Source
          </h3>
          <div style={{ display: 'flex', gap: '16px' }}>
            <label style={{ display: 'flex', alignItems: 'center', cursor: 'pointer' }}>
              <input
                type="radio"
                value="post"
                checked={inputType === 'post'}
                onChange={(e) => setInputType('post')}
                disabled={isProcessing}
                style={{ marginRight: '8px' }}
              />
              <span style={{ fontSize: '14px', fontWeight: '500' }}>LinkedIn Post URL/ID</span>
            </label>
            <label style={{ display: 'flex', alignItems: 'center', cursor: 'pointer' }}>
              <input
                type="radio"
                value="manual"
                checked={inputType === 'manual'}
                onChange={(e) => setInputType('manual')}
                disabled={isProcessing}
                style={{ marginRight: '8px' }}
              />
              <span style={{ fontSize: '14px', fontWeight: '500' }}>Manual Profile URLs</span>
            </label>
          </div>
        </div>

        {/* Conditional Input Fields */}
        {inputType === 'post' && (
          <div style={{ display: 'flex', gap: '10px', marginBottom: '20px' }}>
            <input
              type="text"
              value={postUrl}
              onChange={(e) => setPostUrl(e.target.value)}
              placeholder="Enter LinkedIn Post URL or ID (e.g., 7392508631268835328)"
              style={{
                flex: 1,
                padding: '12px 16px',
                fontSize: '16px',
                border: '1px solid #ddd',
                borderRadius: '6px'
              }}
              disabled={isProcessing}
              required
            />
          </div>
        )}

        {inputType === 'manual' && (
          <div style={{ marginBottom: '20px' }}>
            <label style={{ display: 'block', fontWeight: '500', marginBottom: '6px', fontSize: '14px' }}>
              LinkedIn Profile URLs (one per line)
            </label>
            <textarea
              value={profileUrls}
              onChange={(e) => setProfileUrls(e.target.value)}
              placeholder="https://linkedin.com/in/username1&#10;https://linkedin.com/in/username2&#10;https://linkedin.com/in/username3"
              rows={6}
              style={{
                width: '100%',
                padding: '12px',
                fontSize: '14px',
                border: '1px solid #ddd',
                borderRadius: '6px',
                fontFamily: 'system-ui, sans-serif'
              }}
              disabled={isProcessing}
              required
            />
          </div>
        )}

        {/* Bypass 100-profile limit section (only for manual profiles) */}
        {inputType === 'manual' && (() => {
          const urlCount = profileUrls.split('\n').map(url => url.trim()).filter(url => url).length;
          return urlCount > 100 && (
            <div style={{
              marginBottom: '16px',
              padding: '16px',
              backgroundColor: '#fff3cd',
              border: '1px solid #ffc107',
              borderRadius: '6px'
            }}>
              <div style={{ marginBottom: '12px' }}>
                <label style={{ display: 'flex', alignItems: 'center', cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={bypassLimit}
                    onChange={(e) => {
                      setBypassLimit(e.target.checked);
                      if (!e.target.checked) {
                        setBypassPassword(''); // Clear password when unchecking
                      }
                    }}
                    disabled={isProcessing}
                    style={{ marginRight: '8px', cursor: 'pointer' }}
                  />
                  <span style={{ fontWeight: '600', color: '#856404' }}>
                    🔓 Bypass 100-profile limit ({urlCount} profiles entered)
                  </span>
                </label>
              </div>

              {bypassLimit && (
                <div>
                  <label style={{ display: 'block', fontWeight: '500', marginBottom: '6px', fontSize: '14px', color: '#856404' }}>
                    Password Required:
                  </label>
                  <input
                    type="password"
                    value={bypassPassword}
                    onChange={(e) => setBypassPassword(e.target.value)}
                    placeholder="Enter portal password to bypass limit"
                    style={{
                      width: '100%',
                      padding: '10px 12px',
                      fontSize: '14px',
                      border: '1px solid #ffc107',
                      borderRadius: '6px',
                      backgroundColor: 'white'
                    }}
                    disabled={isProcessing}
                  />
                  <div style={{ marginTop: '6px', fontSize: '12px', color: '#856404' }}>
                    ⚠️ This bypass is for this request only. Use the same password as portal login.
                  </div>
                </div>
              )}
            </div>
          );
        })()}

        {/* Submit Button */}
        <button
          type="submit"
          disabled={isProcessing}
          style={{
            padding: '12px 32px',
            fontSize: '16px',
            fontWeight: '600',
            backgroundColor: isProcessing ? '#ccc' : '#0066cc',
            color: 'white',
            border: 'none',
            borderRadius: '6px',
            cursor: isProcessing ? 'not-allowed' : 'pointer',
            width: '100%'
          }}
        >
          {isProcessing ? 'Processing...' : 'Start Custom Evaluation'}
        </button>
      </form>

      {error && (
        <div style={{
          padding: '12px 16px',
          backgroundColor: '#fee',
          border: '1px solid #fcc',
          borderRadius: '6px',
          color: '#c00',
          marginBottom: '20px'
        }}>
          {error}
        </div>
      )}

      {/* Job ID Display */}
      {jobId && (
        <div style={{
          padding: '12px 16px',
          backgroundColor: '#e7f3ff',
          border: '1px solid #b3d9ff',
          borderRadius: '6px',
          color: '#004085',
          marginBottom: '20px',
          fontSize: '14px'
        }}>
          <strong>Job ID:</strong> {jobId}
        </div>
      )}

      {/* Progress Section */}
      {jobStatus && jobStatus.status === 'processing' && (
        <div style={{
          padding: '20px',
          backgroundColor: '#f5f5f5',
          borderRadius: '8px',
          marginBottom: '30px',
          border: '2px solid #0066cc'
        }}>
          <h2 style={{ fontSize: '20px', fontWeight: '600', marginBottom: '12px', color: '#0066cc' }}>
            ⚙️ Processing in Progress
          </h2>
          <div style={{ marginBottom: '8px' }}>
            <strong>Status:</strong> {jobStatus.progress.message}
          </div>
          <div style={{ marginBottom: '16px' }}>
            <strong>Progress:</strong> {jobStatus.progress.current} / {jobStatus.progress.total} profiles
          </div>

          {/* Progress Bar */}
          <div style={{
            height: '24px',
            backgroundColor: '#ddd',
            borderRadius: '12px',
            overflow: 'hidden',
            position: 'relative'
          }}>
            <div style={{
              height: '100%',
              backgroundColor: '#0066cc',
              width: `${jobStatus.progress.total > 0 ? (jobStatus.progress.current / jobStatus.progress.total) * 100 : 0}%`,
              transition: 'width 0.5s ease',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: 'white',
              fontSize: '14px',
              fontWeight: '600'
            }}>
              {jobStatus.progress.total > 0 ?
                `${Math.round((jobStatus.progress.current / jobStatus.progress.total) * 100)}%` :
                '0%'
              }
            </div>
          </div>

          <div style={{ marginTop: '12px', fontSize: '14px', color: '#666' }}>
            ⏱️ This may take a while (~1 minute per profile). Please wait...
          </div>
        </div>
      )}

      {/* Completion Message */}
      {jobStatus && jobStatus.status === 'completed' && (
        <div style={{
          padding: '16px 20px',
          backgroundColor: '#d4edda',
          border: '2px solid #c3e6cb',
          borderRadius: '8px',
          color: '#155724',
          marginBottom: '30px',
          fontSize: '16px',
          fontWeight: '500'
        }}>
          ✅ {jobStatus.progress.message}
        </div>
      )}

      {/* Results Table - Same structure as main page, reuses "ICP Fit" terminology */}
      {leads.length > 0 && (
        <div>
          <h2 style={{ fontSize: '24px', fontWeight: '600', marginBottom: '16px' }}>
            Processed Leads ({leads.length})
          </h2>
          <div style={{ overflowX: 'auto' }}>
            <table style={{
              width: '100%',
              borderCollapse: 'collapse',
              backgroundColor: 'white',
              boxShadow: '0 1px 3px rgba(0,0,0,0.1)',
              borderRadius: '8px',
              overflow: 'hidden'
            }}>
              <thead>
                <tr style={{ backgroundColor: '#f9f9f9', borderBottom: '2px solid #ddd' }}>
                  <th style={{ padding: '12px', textAlign: 'left', fontWeight: '600', width: '150px' }}>Name</th>
                  <th style={{ padding: '12px', textAlign: 'left', fontWeight: '600', width: '150px' }}>Company</th>
                  <th style={{ padding: '12px', textAlign: 'left', fontWeight: '600', width: '180px' }}>Email</th>
                  <th style={{ padding: '12px', textAlign: 'left', fontWeight: '600', width: '130px' }}>Phone</th>
                  <th style={{ padding: '12px', textAlign: 'left', fontWeight: '600', width: '120px' }}>Country</th>
                  <th style={{ padding: '12px', textAlign: 'left', fontWeight: '600', width: '200px' }}>Job Location</th>
                  <th style={{ padding: '12px', textAlign: 'left', fontWeight: '600', width: '120px' }}>Title</th>
                  <th style={{ padding: '12px', textAlign: 'left', fontWeight: '600', width: '100px' }}>ICP Fit</th>
                  <th style={{ padding: '12px', textAlign: 'left', fontWeight: '600', width: '500px' }}>ICP Reason</th>
                  <th style={{ padding: '12px', textAlign: 'left', fontWeight: '600', width: '120px' }}>Validation</th>
                  <th style={{ padding: '12px', textAlign: 'left', fontWeight: '600', width: '300px' }}>Validation Reason</th>
                  <th style={{ padding: '12px', textAlign: 'left', fontWeight: '600', width: '120px' }}>Profile URL</th>
                  <th style={{ padding: '12px', textAlign: 'left', fontWeight: '600', width: '100px' }}>Followers</th>
                  <th style={{ padding: '12px', textAlign: 'left', fontWeight: '600', width: '100px' }}>Connections</th>
                </tr>
              </thead>
              <tbody>
                {leads.map((lead, index) => (
                  <tr key={lead.urn || index} style={{ borderBottom: '1px solid #eee' }}>
                    <td style={{ padding: '12px', width: '150px' }}>{lead.name}</td>
                    <td style={{ padding: '12px', width: '150px' }}>
                      <div>{lead.company_name || 'N/A'}</div>
                      {lead.company_website && (
                        <a href={lead.company_website} target="_blank" rel="noopener noreferrer"
                           style={{ color: '#0066cc', fontSize: '12px', textDecoration: 'none', wordBreak: 'break-all' }}>
                          {lead.company_website}
                        </a>
                      )}
                    </td>
                    <td style={{ padding: '12px', width: '180px', fontSize: '13px' }}>{lead.email || 'N/A'}</td>
                    <td style={{ padding: '12px', width: '130px', fontSize: '13px' }}>{lead.phone || 'N/A'}</td>
                    <td style={{ padding: '12px', width: '120px', fontSize: '13px' }}>{lead.country || 'N/A'}</td>
                    <td style={{ padding: '12px', width: '200px', fontSize: '13px' }}>{lead.current_job_location || 'N/A'}</td>
                    <td style={{ padding: '12px', width: '120px', fontSize: '13px' }}>{lead.title}</td>
                    <td style={{ padding: '12px', width: '100px' }}>
                      <span style={{
                        padding: '4px 12px',
                        borderRadius: '12px',
                        fontSize: '14px',
                        fontWeight: '500',
                        backgroundColor: lead.icp_fit_strength === 'High' ? '#d4edda' :
                                       lead.icp_fit_strength === 'Medium' ? '#fff3cd' : '#f8d7da',
                        color: lead.icp_fit_strength === 'High' ? '#155724' :
                               lead.icp_fit_strength === 'Medium' ? '#856404' : '#721c24'
                      }}>
                        {lead.icp_fit_strength || 'N/A'}
                      </span>
                    </td>
                    <td style={{ padding: '12px', width: '500px', fontSize: '13px' }}>
                      {lead.reason || 'N/A'}
                    </td>
                    <td style={{ padding: '12px', width: '120px' }}>
                      <span
                        style={{
                          padding: '4px 12px',
                          borderRadius: '12px',
                          fontSize: '14px',
                          fontWeight: '500',
                          backgroundColor: lead.validation_judgement === 'Correct' ? '#d4edda' :
                                         lead.validation_judgement === 'Incorrect' ? '#f8d7da' : '#fff3cd',
                          color: lead.validation_judgement === 'Correct' ? '#155724' :
                                 lead.validation_judgement === 'Incorrect' ? '#721c24' : '#856404'
                        }}
                      >
                        {lead.validation_judgement || 'N/A'}
                      </span>
                    </td>
                    <td style={{ padding: '12px', width: '300px', fontSize: '13px' }}>
                      {lead.validation_reason || 'N/A'}
                    </td>
                    <td style={{ padding: '12px', width: '120px' }}>
                      <a
                        href={lead.profile_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        style={{ color: '#0066cc', textDecoration: 'none', fontWeight: '500', fontSize: '13px', wordBreak: 'break-all' }}
                      >
                        {lead.profile_url}
                      </a>
                    </td>
                    <td style={{ padding: '12px', width: '100px', fontSize: '13px', textAlign: 'right' }}>
                      {lead.followers?.toLocaleString() || '0'}
                    </td>
                    <td style={{ padding: '12px', width: '100px', fontSize: '13px', textAlign: 'right' }}>
                      {lead.connections?.toLocaleString() || '0'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Skipped Profiles Section */}
      {skippedProfiles.length > 0 && (
        <div style={{ marginTop: '40px' }}>
          <h2 style={{ fontSize: '24px', fontWeight: '600', marginBottom: '16px', color: '#d97706' }}>
            ⚠️ Skipped Profiles ({skippedProfiles.length})
          </h2>
          <div style={{ backgroundColor: '#fff3cd', padding: '16px', borderRadius: '8px', marginBottom: '16px', border: '1px solid #ffc107' }}>
            <strong>Note:</strong> These profiles were skipped due to timeouts ({'>'}180s) or errors during processing.
          </div>
          <div style={{ overflowX: 'auto' }}>
            <table style={{
              width: '100%',
              borderCollapse: 'collapse',
              backgroundColor: 'white',
              boxShadow: '0 1px 3px rgba(0,0,0,0.1)',
              borderRadius: '8px',
              overflow: 'hidden'
            }}>
              <thead>
                <tr style={{ backgroundColor: '#fff3cd', borderBottom: '2px solid #ffc107' }}>
                  <th style={{ padding: '12px', textAlign: 'left', fontWeight: '600' }}>Name</th>
                  <th style={{ padding: '12px', textAlign: 'left', fontWeight: '600' }}>Skip Reason</th>
                  <th style={{ padding: '12px', textAlign: 'left', fontWeight: '600' }}>Profile</th>
                </tr>
              </thead>
              <tbody>
                {skippedProfiles.map((profile, index) => (
                  <tr key={profile.urn || index} style={{ borderBottom: '1px solid #eee' }}>
                    <td style={{ padding: '12px' }}>{profile.name || 'Unknown'}</td>
                    <td style={{ padding: '12px', maxWidth: '400px', color: '#d97706' }}>
                      {profile.reason || 'Unknown reason'}
                    </td>
                    <td style={{ padding: '12px' }}>
                      <a
                        href={profile.profile_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        style={{ color: '#0066cc', textDecoration: 'none', fontWeight: '500' }}
                      >
                        View Profile →
                      </a>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
      </div>
    </>
  );
}

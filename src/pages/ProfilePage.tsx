import { useState, useEffect, useCallback, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { AppShell } from '@/components/common/AppShell';
import { StatusBadge } from '@/components/common/StatusBadge';
import {
  User, Mail, Phone, Lock, Save, ArrowLeft, CheckCircle, Eye, EyeOff,
  UserPlus, Trash2, Users, Camera, X
} from 'lucide-react';
import {
  updateProfileInfo, updateCredentials,
  uploadAvatar as apiUploadAvatar, removeAvatar as apiRemoveAvatar,
} from '@/src/lib/api';
import { useAuth } from '@/src/context/AuthContext';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { supabase } from '@/lib/supabase/client';
import { toast } from 'sonner';

interface LinkedParent {
  id: string;
  name: string;
}

export default function ProfilePage() {
  const navigate = useNavigate();
  const { user, authLoading, setUser } = useAuth();

  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [profileSaving, setProfileSaving] = useState(false);

  const [newPass, setNewPass] = useState('');
  const [confirmPass, setConfirmPass] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [passSaving, setPassSaving] = useState(false);

  const [newEmail, setNewEmail] = useState('');
  const [emailSaving, setEmailSaving] = useState(false);

  const [avatarUploading, setAvatarUploading] = useState(false);
  const avatarInputRef = useRef<HTMLInputElement>(null);

  const [linkedParents, setLinkedParents] = useState<LinkedParent[]>([]);
  const [parentEmail, setParentEmail] = useState('');
  const [parentSaving, setParentSaving] = useState(false);
  const [removingId, setRemovingId] = useState<string | null>(null);
  const [confirmAction, setConfirmAction] = useState<{
    title: string;
    description: string;
    destructive?: boolean;
    onConfirm: () => Promise<void>;
  } | null>(null);

  const fetchLinkedParents = useCallback(async (studentId?: string) => {
    const uid = studentId ?? user?.id;
    if (!uid) return;
    const { data: links } = await supabase
      .from('parent_students')
      .select('parent_id, profiles!parent_students_parent_id_fkey(id, name)')
      .eq('student_id', uid);
    setLinkedParents(
      (links ?? [])
        .map((l: any) => (l.profiles ? { id: l.profiles.id, name: l.profiles.name } : null))
        .filter(Boolean) as LinkedParent[]
    );
  }, [user?.id]);

  useEffect(() => {
    if (authLoading) return;
    if (!user) { navigate('/'); return; }
    setName(user.name);
    setPhone(user.phone || '');
    if (user.role === 'student') fetchLinkedParents(user.id);
  }, [authLoading, user, navigate, fetchLinkedParents]);

  const saveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setConfirmAction({
      title: 'Save Profile Changes?',
      description: 'Update your display name and phone number.',
      onConfirm: async () => {
        setProfileSaving(true);
        try {
          await updateProfileInfo(user.id, { name, phone, route_id: user.route_id });
          setUser(prev => prev ? { ...prev, name, phone } : prev);
          toast.success('Profile updated successfully!');
        } catch (err: any) {
          toast.error(err?.message || 'Update failed');
        } finally {
          setProfileSaving(false);
        }
      },
    });
  };

  const savePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newPass !== confirmPass) { toast.error('Passwords do not match'); return; }
    if (newPass.length < 6) { toast.error('Password must be at least 6 characters'); return; }
    setConfirmAction({
      title: 'Update Password?',
      description: 'Your account password will be changed immediately.',
      onConfirm: async () => {
        setPassSaving(true);
        try {
          await updateCredentials({ password: newPass });
          setNewPass('');
          setConfirmPass('');
          toast.success('Password changed successfully!');
        } catch (err: any) {
          toast.error(err?.message || 'Failed to change password');
        } finally {
          setPassSaving(false);
        }
      },
    });
  };

  const saveEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    setConfirmAction({
      title: 'Update Email Address?',
      description: `A confirmation link will be sent to ${newEmail}.`,
      onConfirm: async () => {
        setEmailSaving(true);
        try {
          await updateCredentials({ email: newEmail });
          toast.success('Confirmation email sent! Check your inbox.');
          setNewEmail('');
        } catch (err: any) {
          toast.error(err?.message || 'Failed to update email');
        } finally {
          setEmailSaving(false);
        }
      },
    });
  };

  const goBack = () => {
    const role = user?.role;
    if (role === 'admin' || role === 'transport_head') navigate('/admin');
    else if (role === 'driver') navigate('/driver');
    else if (role === 'parent') navigate('/parent');
    else navigate('/student');
  };

  const uploadAvatar = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !user) return;
    setAvatarUploading(true);
    try {
      const url = await apiUploadAvatar(user.id, file);
      setUser(prev => prev ? { ...prev, avatar_url: url } : prev);
      toast.success('Profile photo updated!');
    } catch (err: any) {
      toast.error(err?.message || 'Upload failed');
    } finally {
      setAvatarUploading(false);
      if (avatarInputRef.current) avatarInputRef.current.value = '';
    }
  };

  const removeAvatar = async () => {
    if (!user) return;
    setConfirmAction({
      title: 'Remove Profile Photo?',
      description: 'Your current profile avatar will be removed.',
      destructive: true,
      onConfirm: async () => {
        setAvatarUploading(true);
        try {
          await apiRemoveAvatar(user.id);
          setUser(prev => prev ? { ...prev, avatar_url: null } : prev);
          toast.success('Photo removed.');
        } catch (err: any) {
          toast.error(err?.message || 'Remove failed');
        } finally {
          setAvatarUploading(false);
        }
      },
    });
  };

  const linkParent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setParentSaving(true);
    try {
      const { error } = await supabase.rpc('link_parent_by_email', { parent_email: parentEmail });
      if (error) throw new Error(error.message);
      setParentEmail('');
      await fetchLinkedParents(user.id);
      toast.success('Parent linked!');
    } catch (err: any) {
      toast.error(err?.message || 'Failed to link parent');
    } finally {
      setParentSaving(false);
    }
  };

  const removeParent = async (parentId: string) => {
    if (!user) return;
    setConfirmAction({
      title: 'Remove Linked Parent?',
      description: 'This parent will no longer be able to track your bus or view your boarding history.',
      destructive: true,
      onConfirm: async () => {
        setRemovingId(parentId);
        try {
          const { error } = await supabase
            .from('parent_students')
            .delete()
            .eq('student_id', user.id)
            .eq('parent_id', parentId);
          if (error) throw new Error(error.message);
          setLinkedParents(prev => prev.filter(p => p.id !== parentId));
          toast.success('Parent access removed.');
        } catch (err: any) {
          toast.error(err?.message || 'Failed to remove parent');
        } finally {
          setRemovingId(null);
        }
      },
    });
  };

  if (authLoading || !user) {
    return (
      <div className="min-h-screen bg-[#f0f4f8] flex items-center justify-center">
        <div className="w-10 h-10 border-2 border-slate-200 border-t-[#0B1437] rounded-full animate-spin" />
      </div>
    );
  }

  return (
    <AppShell user={user}>
      {/* Hero Banner */}
      <div className="rounded-3xl bg-gradient-to-r from-[#0B1437] to-[#082925] text-white p-6 sm:p-8 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <div className="relative">
            <div className="w-16 h-16 rounded-2xl bg-white/15 border border-white/20 flex items-center justify-center text-2xl font-bold overflow-hidden">
              {user.avatar_url
                ? <img src={user.avatar_url} alt={user.name} className="w-full h-full object-cover" />
                : user.name?.charAt(0).toUpperCase()
              }
            </div>
            <button
              type="button"
              onClick={() => avatarInputRef.current?.click()}
              disabled={avatarUploading}
              className="absolute -bottom-1 -right-1 w-7 h-7 rounded-full bg-emerald-400 text-teal-950 flex items-center justify-center shadow-sm hover:bg-emerald-300 cursor-pointer"
              title="Upload photo"
            >
              <Camera className="w-3.5 h-3.5" />
            </button>
            <input ref={avatarInputRef} type="file" accept="image/*" className="hidden" onChange={uploadAvatar} />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-2xl font-bold tracking-tight">{user.name}</h1>
              <StatusBadge status="active" label={user.role.replace('_', ' ')} />
            </div>
            <p className="text-sm text-slate-300">{user.email}</p>
            {user.avatar_url && (
              <button
                type="button"
                onClick={removeAvatar}
                className="text-xs text-rose-300 hover:text-rose-200 mt-1 flex items-center gap-1"
              >
                <X className="w-3 h-3" /> Remove photo
              </button>
            )}
          </div>
        </div>
        <button
          onClick={goBack}
          className="bg-white/10 text-white border border-white/20 hover:bg-white/20 rounded-full px-5 py-2.5 text-xs font-bold flex items-center gap-1.5 self-start sm:self-auto cursor-pointer"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          Back to Dashboard
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Personal Info */}
        <form onSubmit={saveProfile} className="bg-white rounded-3xl border border-slate-200/80 shadow-sm p-6 space-y-4">
          <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
            <User className="w-4 h-4 text-[#0B1437]" /> Personal Information
          </h2>
          <div>
            <label className="text-xs font-semibold text-slate-600 uppercase tracking-wider block mb-1.5">Full Name</label>
            <input
              type="text"
              value={name}
              onChange={e => setName(e.target.value)}
              className="w-full px-4 py-2.5 rounded-2xl bg-slate-50 border border-slate-200 text-sm text-slate-900 focus:outline-none focus:border-[#0B1437] focus:bg-white"
              required
            />
          </div>
          <div>
            <label className="text-xs font-semibold text-slate-600 uppercase tracking-wider block mb-1.5">Phone Number</label>
            <div className="relative">
              <Phone className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
              <input
                type="tel"
                value={phone}
                onChange={e => setPhone(e.target.value)}
                className="w-full pl-10 pr-4 py-2.5 rounded-2xl bg-slate-50 border border-slate-200 text-sm text-slate-900 focus:outline-none focus:border-[#0B1437] focus:bg-white"
                placeholder="+91 98765 43210"
              />
            </div>
          </div>
          <button
            type="submit"
            disabled={profileSaving}
            className="bg-[#0B1437] text-white font-bold rounded-full px-5 py-2.5 text-xs hover:bg-[#111f54] flex items-center gap-1.5 cursor-pointer"
          >
            <Save className="w-3.5 h-3.5" />
            {profileSaving ? 'Saving...' : 'Save Changes'}
          </button>
        </form>

        {/* Change Password */}
        <form onSubmit={savePassword} className="bg-white rounded-3xl border border-slate-200/80 shadow-sm p-6 space-y-4">
          <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
            <Lock className="w-4 h-4 text-[#0B1437]" /> Security &amp; Password
          </h2>
          <div>
            <label className="text-xs font-semibold text-slate-600 uppercase tracking-wider block mb-1.5">New Password</label>
            <div className="relative">
              <input
                type={showPass ? 'text' : 'password'}
                value={newPass}
                onChange={e => setNewPass(e.target.value)}
                className="w-full px-4 py-2.5 pr-10 rounded-2xl bg-slate-50 border border-slate-200 text-sm text-slate-900 focus:outline-none focus:border-[#0B1437] focus:bg-white"
                placeholder="Minimum 6 characters"
                required
              />
              <button type="button" onClick={() => setShowPass(!showPass)} className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400">
                {showPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>
          <div>
            <label className="text-xs font-semibold text-slate-600 uppercase tracking-wider block mb-1.5">Confirm Password</label>
            <input
              type={showPass ? 'text' : 'password'}
              value={confirmPass}
              onChange={e => setConfirmPass(e.target.value)}
              className="w-full px-4 py-2.5 rounded-2xl bg-slate-50 border border-slate-200 text-sm text-slate-900 focus:outline-none focus:border-[#0B1437] focus:bg-white"
              placeholder="Repeat password"
              required
            />
          </div>
          <button
            type="submit"
            disabled={passSaving}
            className="bg-[#0B1437] text-white font-bold rounded-full px-5 py-2.5 text-xs hover:bg-[#111f54] flex items-center gap-1.5 cursor-pointer"
          >
            <CheckCircle className="w-3.5 h-3.5" />
            {passSaving ? 'Updating...' : 'Update Password'}
          </button>
        </form>

        {/* Update Email */}
        <form onSubmit={saveEmail} className="bg-white rounded-3xl border border-slate-200/80 shadow-sm p-6 space-y-4">
          <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
            <Mail className="w-4 h-4 text-[#0B1437]" /> Email Address
          </h2>
          <p className="text-xs text-slate-500">Current email: <span className="font-semibold text-slate-900">{user.email}</span></p>
          <input
            type="email"
            value={newEmail}
            onChange={e => setNewEmail(e.target.value)}
            className="w-full px-4 py-2.5 rounded-2xl bg-slate-50 border border-slate-200 text-sm text-slate-900 focus:outline-none focus:border-[#0B1437] focus:bg-white"
            placeholder="new-email@college.edu"
            required
          />
          <button
            type="submit"
            disabled={emailSaving}
            className="bg-white text-slate-700 border border-slate-200 hover:bg-slate-50 font-bold rounded-full px-5 py-2.5 text-xs cursor-pointer"
          >
            {emailSaving ? 'Sending...' : 'Update Email'}
          </button>
        </form>

        {/* Parent Linking (Student only) */}
        {user.role === 'student' && (
          <div className="bg-white rounded-3xl border border-slate-200/80 shadow-sm p-6 space-y-4">
            <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <Users className="w-4 h-4 text-[#0B1437]" /> Linked Parent Accounts
            </h2>
            <form onSubmit={linkParent} className="flex gap-2">
              <input
                type="email"
                value={parentEmail}
                onChange={e => setParentEmail(e.target.value)}
                placeholder="parent@college.edu"
                required
                className="flex-1 px-4 py-2.5 rounded-2xl bg-slate-50 border border-slate-200 text-sm text-slate-900 focus:outline-none focus:border-[#0B1437] focus:bg-white"
              />
              <button
                type="submit"
                disabled={parentSaving}
                className="bg-emerald-400 text-teal-950 font-bold rounded-full px-4 py-2.5 text-xs hover:bg-emerald-300 flex items-center gap-1.5 shrink-0 cursor-pointer"
              >
                <UserPlus className="w-3.5 h-3.5" />
                {parentSaving ? 'Linking...' : 'Link'}
              </button>
            </form>
            <div className="space-y-2">
              {linkedParents.map(p => (
                <div key={p.id} className="flex items-center justify-between p-3 rounded-2xl bg-slate-50 border border-slate-200/70">
                  <span className="text-sm font-semibold text-slate-900">{p.name}</span>
                  <button
                    type="button"
                    onClick={() => removeParent(p.id)}
                    disabled={removingId === p.id}
                    className="text-rose-600 hover:text-rose-700 p-1.5 rounded-full hover:bg-rose-50 cursor-pointer"
                    title="Remove parent"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
              {linkedParents.length === 0 && (
                <p className="text-xs text-slate-400">No parent accounts linked yet.</p>
              )}
            </div>
          </div>
        )}
      </div>

      <AlertDialog open={!!confirmAction} onOpenChange={(o) => { if (!o) setConfirmAction(null); }}>
        <AlertDialogContent className="rounded-3xl bg-white border-slate-200">
          <AlertDialogHeader>
            <AlertDialogTitle className={confirmAction?.destructive ? 'text-rose-700' : 'text-slate-900'}>
              {confirmAction?.title}
            </AlertDialogTitle>
            <AlertDialogDescription className="text-slate-600">
              {confirmAction?.description}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="rounded-full border-slate-200">Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={async () => {
                const fn = confirmAction?.onConfirm;
                setConfirmAction(null);
                if (fn) await fn();
              }}
              className={`rounded-full text-white ${
                confirmAction?.destructive
                  ? 'bg-rose-600 hover:bg-rose-700'
                  : 'bg-[#0B1437] hover:bg-[#111f54]'
              }`}
            >
              Confirm
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </AppShell>
  );
}

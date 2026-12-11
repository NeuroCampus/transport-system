import { useState, useEffect, useCallback, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import DashboardNav from '@/components/dashboard-nav';
import { User, Mail, Phone, Lock, Save, ArrowLeft, CheckCircle, Eye, EyeOff, Shield, UserPlus, Trash2, Users, Camera, X } from 'lucide-react';
import {
  getCurrentUser, updateProfileInfo, updateCredentials,
  uploadAvatar as apiUploadAvatar, removeAvatar as apiRemoveAvatar,
  type UserProfile as ApiUserProfile,
} from '@/src/lib/api';
import { supabase } from '@/lib/supabase/client';

interface UserProfile extends ApiUserProfile {
  phone: string | null;
}

interface LinkedParent {
  id: string;
  name: string;
  email: string;
}

export default function ProfilePage() {
  const navigate = useNavigate();
  const [user, setUser] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState(true);

  // Name / phone form
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [profileSaving, setProfileSaving] = useState(false);
  const [profileMsg, setProfileMsg] = useState('');
  const [profileOk, setProfileOk] = useState(false);

  // Password form
  const [newPass, setNewPass] = useState('');
  const [confirmPass, setConfirmPass] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [passSaving, setPassSaving] = useState(false);
  const [passMsg, setPassMsg] = useState('');
  const [passOk, setPassOk] = useState(false);

  // Email form
  const [newEmail, setNewEmail] = useState('');
  const [emailSaving, setEmailSaving] = useState(false);
  const [emailMsg, setEmailMsg] = useState('');
  const [emailOk, setEmailOk] = useState(false);

  // Avatar upload
  const [avatarUploading, setAvatarUploading] = useState(false);
  const [avatarMsg, setAvatarMsg] = useState('');
  const [avatarOk, setAvatarOk] = useState(false);
  const avatarInputRef = useRef<HTMLInputElement>(null);

  // Parent linking (student only)
  const [linkedParents, setLinkedParents] = useState<LinkedParent[]>([]);
  const [parentEmail, setParentEmail] = useState('');
  const [parentSaving, setParentSaving] = useState(false);
  const [parentMsg, setParentMsg] = useState('');
  const [parentOk, setParentOk] = useState(false);
  const [removingId, setRemovingId] = useState<string | null>(null);

  const fetchLinkedParents = useCallback(async (studentId?: string) => {
    const uid = studentId ?? user?.id;
    if (!uid) return;
    const { data: links } = await supabase
      .from('parent_students')
      .select('parent_id, profiles!parent_students_parent_id_fkey(id, name)')
      .eq('student_id', uid);
    setLinkedParents(
      (links ?? [])
        .map((l: any) => l.profiles ? { id: l.profiles.id, name: l.profiles.name, email: '' } : null)
        .filter(Boolean) as LinkedParent[]
    );
  }, [user?.id]);

  useEffect(() => {
    getCurrentUser().then(u => {
      if (!u) { navigate('/'); return; }
      setUser(u);
      setName(u.name);
      setPhone(u.phone || '');
      if (u.role === 'student') fetchLinkedParents(u.id);
      setLoading(false);
    });
  }, [navigate, fetchLinkedParents]);

  const flash = (
    setMsg: (m: string) => void,
    setOk: (b: boolean) => void,
    msg: string,
    ok: boolean
  ) => {
    setMsg(msg);
    setOk(ok);
    setTimeout(() => { setMsg(''); setOk(false); }, 4000);
  };

  const saveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setProfileSaving(true);
    try {
      await updateProfileInfo(user.id, { name, phone, route_id: user.route_id });
      setUser(prev => prev ? { ...prev, name, phone } : prev);
      flash(setProfileMsg, setProfileOk, 'Profile updated successfully!', true);
    } catch (err: any) {
      flash(setProfileMsg, setProfileOk, err?.message || 'Update failed', false);
    } finally {
      setProfileSaving(false);
    }
  };

  const savePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newPass !== confirmPass) {
      flash(setPassMsg, setPassOk, 'Passwords do not match', false); return;
    }
    if (newPass.length < 6) {
      flash(setPassMsg, setPassOk, 'Password must be at least 6 characters', false); return;
    }
    setPassSaving(true);
    try {
      await updateCredentials({ password: newPass });
      setNewPass(''); setConfirmPass('');
      flash(setPassMsg, setPassOk, 'Password changed successfully!', true);
    } catch (err: any) {
      flash(setPassMsg, setPassOk, err?.message || 'Failed to change password', false);
    } finally {
      setPassSaving(false);
    }
  };

  const saveEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    setEmailSaving(true);
    try {
      await updateCredentials({ email: newEmail });
      flash(setEmailMsg, setEmailOk, 'Confirmation email sent! Check your inbox.', true);
      setNewEmail('');
    } catch (err: any) {
      flash(setEmailMsg, setEmailOk, err?.message || 'Failed to update email', false);
    } finally {
      setEmailSaving(false);
    }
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
    setAvatarMsg('');
    try {
      const url = await apiUploadAvatar(user.id, file);
      setUser(prev => prev ? { ...prev, avatar_url: url } : prev);
      flash(setAvatarMsg, setAvatarOk, 'Profile photo updated!', true);
    } catch (err: any) {
      flash(setAvatarMsg, setAvatarOk, err?.message || 'Upload failed', false);
    } finally {
      setAvatarUploading(false);
      if (avatarInputRef.current) avatarInputRef.current.value = '';
    }
  };

  const removeAvatar = async () => {
    if (!user) return;
    setAvatarUploading(true);
    try {
      await apiRemoveAvatar(user.id);
      setUser(prev => prev ? { ...prev, avatar_url: null } : prev);
      flash(setAvatarMsg, setAvatarOk, 'Photo removed.', true);
    } catch (err: any) {
      flash(setAvatarMsg, setAvatarOk, err?.message || 'Remove failed', false);
    } finally {
      setAvatarUploading(false);
    }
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
      flash(setParentMsg, setParentOk, 'Parent linked!', true);
    } catch (err: any) {
      flash(setParentMsg, setParentOk, err?.message || 'Failed to link parent', false);
    } finally {
      setParentSaving(false);
    }
  };

  const removeParent = async (parentId: string) => {
    if (!user) return;
    setRemovingId(parentId);
    try {
      const { error } = await supabase
        .from('parent_students')
        .delete()
        .eq('student_id', user.id)
        .eq('parent_id', parentId);
      if (error) throw new Error(error.message);
      setLinkedParents(prev => prev.filter(p => p.id !== parentId));
      flash(setParentMsg, setParentOk, 'Parent access removed.', true);
    } catch (err: any) {
      flash(setParentMsg, setParentOk, err?.message || 'Failed to remove parent', false);
    } finally {
      setRemovingId(null);
    }
  };

  if (loading || !user) return (
    <div className="min-h-screen bg-background flex items-center justify-center">
      <div className="w-8 h-8 border-2 border-primary/30 border-t-primary rounded-full animate-spin" />
    </div>
  );

  return (
    <div className="min-h-screen bg-background text-foreground flex flex-col">
      {user && <DashboardNav user={user} />}

      <main className="flex-1 p-4 lg:p-6 max-w-2xl mx-auto w-full space-y-6">
        {/* Header */}
        <div className="flex items-center gap-3">
          <button onClick={goBack} className="p-2 rounded-lg hover:bg-muted text-muted-foreground hover:text-foreground transition-colors">
            <ArrowLeft className="w-4 h-4" />
          </button>
          <div>
            <h1 className="text-xl font-bold text-foreground" style={{ fontFamily: 'var(--font-space-grotesk)' }}>Profile & Settings</h1>
            <p className="text-sm text-muted-foreground">{user.email}</p>
          </div>
        </div>

        {/* Profile photo card */}
        <div className="bg-card rounded-xl border border-border/50 p-5">
          <div className="flex items-center gap-4">
            {/* Avatar with upload overlay */}
            <div className="relative shrink-0">
              <div className="w-20 h-20 rounded-full bg-muted border-2 border-border flex items-center justify-center overflow-hidden text-3xl font-bold text-muted-foreground">
                {user.avatar_url
                  ? <img src={user.avatar_url} alt={user.name} className="w-full h-full object-cover" />
                  : user.name?.charAt(0).toUpperCase()
                }
              </div>
              <button
                type="button"
                onClick={() => avatarInputRef.current?.click()}
                disabled={avatarUploading}
                className="absolute -bottom-1 -right-1 w-7 h-7 rounded-full bg-primary flex items-center justify-center border-2 border-background hover:bg-primary/80 transition-colors disabled:opacity-60"
                aria-label="Upload photo"
              >
                {avatarUploading
                  ? <span className="w-3.5 h-3.5 border border-primary-foreground/30 border-t-primary-foreground rounded-full animate-spin" />
                  : <Camera className="w-3.5 h-3.5 text-primary-foreground" />
                }
              </button>
              <input
                ref={avatarInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp,image/gif"
                className="hidden"
                onChange={uploadAvatar}
              />
            </div>

            <div className="flex-1 min-w-0">
              <div className="text-lg font-bold text-foreground">{user.name}</div>
              <div className="text-sm text-muted-foreground truncate">{user.email}</div>
              <span className="text-xs bg-primary/10 text-primary px-2 py-0.5 rounded-full border border-primary/20 font-medium capitalize">
                {user.role}
              </span>
            </div>

            {user.avatar_url && (
              <button
                type="button"
                onClick={removeAvatar}
                disabled={avatarUploading}
                className="p-1.5 rounded-lg hover:bg-red-400/10 text-muted-foreground hover:text-red-400 transition-colors shrink-0"
                aria-label="Remove photo"
                title="Remove photo"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          {avatarMsg && (
            <div className={`mt-3 flex items-center gap-2 text-sm rounded-lg px-3 py-2 border ${avatarOk ? 'bg-[#10b981]/10 text-[#10b981] border-[#10b981]/20' : 'bg-red-400/10 text-red-400 border-red-400/20'}`}>
              {avatarOk && <CheckCircle className="w-4 h-4 shrink-0" />}
              {avatarMsg}
            </div>
          )}
          <p className="mt-2 text-xs text-muted-foreground">JPEG, PNG, WebP or GIF · max 2 MB</p>
        </div>

        {/* Name & Phone */}
        <form onSubmit={saveProfile} className="bg-card rounded-xl border border-border/50 p-5 space-y-4">
          <div className="flex items-center gap-2 mb-1">
            <User className="w-4 h-4 text-muted-foreground" />
            <span className="text-sm font-semibold text-foreground">Personal Info</span>
          </div>

          <div className="space-y-3">
            <div>
              <label className="text-xs text-muted-foreground block mb-1.5">Display Name</label>
              <input
                value={name}
                onChange={e => setName(e.target.value)}
                className="w-full bg-muted border border-border rounded-lg px-3 py-2.5 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:border-primary/50 transition-colors"
                placeholder="Your full name"
                required
              />
            </div>
            <div>
              <div className="flex items-center gap-1 text-xs text-muted-foreground mb-1.5">
                <Phone className="w-3 h-3" />
                <label htmlFor="phone">Phone Number</label>
              </div>
              <input
                id="phone"
                value={phone}
                onChange={e => setPhone(e.target.value)}
                className="w-full bg-muted border border-border rounded-lg px-3 py-2.5 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:border-primary/50 transition-colors"
                placeholder="+91 9876543210"
                type="tel"
                autoComplete="tel"
              />
            </div>
          </div>

          {profileMsg && (
            <div className={`flex items-center gap-2 text-sm rounded-lg px-3 py-2 border ${profileOk ? 'bg-[#10b981]/10 text-[#10b981] border-[#10b981]/20' : 'bg-red-400/10 text-red-400 border-red-400/20'}`}>
              {profileOk && <CheckCircle className="w-4 h-4 shrink-0" />}
              {profileMsg}
            </div>
          )}

          <button
            type="submit"
            disabled={profileSaving}
            className="w-full py-2.5 rounded-lg bg-primary text-primary-foreground font-semibold text-sm flex items-center justify-center gap-2 hover:bg-primary/90 disabled:opacity-60 transition-all"
          >
            {profileSaving
              ? <span className="w-4 h-4 border-2 border-primary-foreground/30 border-t-primary-foreground rounded-full animate-spin" />
              : <><Save className="w-4 h-4" /> Save Changes</>
            }
          </button>
        </form>

        {/* Change Email */}
        <form onSubmit={saveEmail} className="bg-card rounded-xl border border-border/50 p-5 space-y-4">
          <div className="flex items-center gap-2 mb-1">
            <Mail className="w-4 h-4 text-muted-foreground" />
            <span className="text-sm font-semibold text-foreground">Change Email</span>
          </div>

          <div>
            <label className="text-xs text-muted-foreground block mb-1.5">Current email: <span className="text-foreground">{user.email}</span></label>
            <input
              value={newEmail}
              onChange={e => setNewEmail(e.target.value)}
              type="email"
              className="w-full bg-muted border border-border rounded-lg px-3 py-2.5 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:border-primary/50 transition-colors"
              placeholder="new@email.com"
              required
            />
            <p className="text-xs text-muted-foreground mt-1.5">A confirmation link will be sent to both addresses.</p>
          </div>

          {emailMsg && (
            <div className={`flex items-center gap-2 text-sm rounded-lg px-3 py-2 border ${emailOk ? 'bg-[#10b981]/10 text-[#10b981] border-[#10b981]/20' : 'bg-red-400/10 text-red-400 border-red-400/20'}`}>
              {emailOk && <CheckCircle className="w-4 h-4 shrink-0" />}
              {emailMsg}
            </div>
          )}

          <button
            type="submit"
            disabled={emailSaving || !newEmail}
            className="w-full py-2.5 rounded-lg bg-muted border border-border text-foreground font-semibold text-sm flex items-center justify-center gap-2 hover:bg-muted/70 disabled:opacity-60 transition-all"
          >
            {emailSaving
              ? <span className="w-4 h-4 border-2 border-current/30 border-t-current rounded-full animate-spin" />
              : <><Mail className="w-4 h-4" /> Update Email</>
            }
          </button>
        </form>

        {/* Change Password */}
        <form onSubmit={savePassword} className="bg-card rounded-xl border border-border/50 p-5 space-y-4">
          <div className="flex items-center gap-2 mb-1">
            <Lock className="w-4 h-4 text-muted-foreground" />
            <span className="text-sm font-semibold text-foreground">Change Password</span>
          </div>

          <div className="space-y-3">
            <div className="relative">
              <label className="text-xs text-muted-foreground block mb-1.5">New Password</label>
              <input
                value={newPass}
                onChange={e => setNewPass(e.target.value)}
                type={showPass ? 'text' : 'password'}
                className="w-full bg-muted border border-border rounded-lg px-3 py-2.5 pr-9 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:border-primary/50 transition-colors"
                placeholder="Minimum 6 characters"
                required
              />
              <button type="button" onClick={() => setShowPass(p => !p)} className="absolute right-2.5 top-8 text-muted-foreground hover:text-foreground">
                {showPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
            <div>
              <label className="text-xs text-muted-foreground block mb-1.5">Confirm New Password</label>
              <input
                value={confirmPass}
                onChange={e => setConfirmPass(e.target.value)}
                type={showPass ? 'text' : 'password'}
                className="w-full bg-muted border border-border rounded-lg px-3 py-2.5 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:border-primary/50 transition-colors"
                placeholder="Repeat new password"
                required
              />
            </div>
          </div>

          {passMsg && (
            <div className={`flex items-center gap-2 text-sm rounded-lg px-3 py-2 border ${passOk ? 'bg-[#10b981]/10 text-[#10b981] border-[#10b981]/20' : 'bg-red-400/10 text-red-400 border-red-400/20'}`}>
              {passOk && <CheckCircle className="w-4 h-4 shrink-0" />}
              {passMsg}
            </div>
          )}

          <button
            type="submit"
            disabled={passSaving || !newPass || !confirmPass}
            className="w-full py-2.5 rounded-lg bg-muted border border-border text-foreground font-semibold text-sm flex items-center justify-center gap-2 hover:bg-muted/70 disabled:opacity-60 transition-all"
          >
            {passSaving
              ? <span className="w-4 h-4 border-2 border-current/30 border-t-current rounded-full animate-spin" />
              : <><Shield className="w-4 h-4" /> Change Password</>
            }
          </button>
        </form>

        {/* Parent Access — students only */}
        {user.role === 'student' && (
          <div className="bg-card rounded-xl border border-border/50 p-5 space-y-4">
            <div className="flex items-center gap-2 mb-1">
              <Users className="w-4 h-4 text-muted-foreground" />
              <span className="text-sm font-semibold text-foreground">Parent Access</span>
            </div>
            <p className="text-xs text-muted-foreground -mt-2">
              Allow a parent to track your bus and view your attendance. They must have a parent account registered first.
            </p>

            {/* Linked parents list */}
            {linkedParents.length > 0 && (
              <ul className="space-y-2">
                {linkedParents.map(p => (
                  <li key={p.id} className="flex items-center justify-between bg-muted/60 border border-border/50 rounded-lg px-3 py-2.5">
                    <div>
                      <div className="text-sm font-medium text-foreground">{p.name}</div>
                      <div className="text-xs text-muted-foreground">{p.email}</div>
                    </div>
                    <button
                      onClick={() => removeParent(p.id)}
                      disabled={removingId === p.id}
                      className="p-1.5 rounded-lg hover:bg-red-400/10 text-muted-foreground hover:text-red-400 transition-colors disabled:opacity-50"
                      title="Remove parent access"
                      aria-label={`Remove ${p.name}`}
                    >
                      {removingId === p.id
                        ? <span className="w-4 h-4 border-2 border-current/30 border-t-current rounded-full animate-spin block" />
                        : <Trash2 className="w-4 h-4" />
                      }
                    </button>
                  </li>
                ))}
              </ul>
            )}

            {linkedParents.length === 0 && (
              <div className="text-xs text-muted-foreground text-center py-2 bg-muted/40 rounded-lg border border-dashed border-border">
                No parents linked yet.
              </div>
            )}

            {/* Add parent form */}
            <form onSubmit={linkParent} className="flex gap-2">
              <input
                type="email"
                value={parentEmail}
                onChange={e => setParentEmail(e.target.value)}
                className="flex-1 bg-muted border border-border rounded-lg px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:border-primary/50 transition-colors"
                placeholder="parent@email.com"
                required
              />
              <button
                type="submit"
                disabled={parentSaving || !parentEmail}
                className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-primary text-primary-foreground font-semibold text-sm hover:bg-primary/90 disabled:opacity-60 transition-all whitespace-nowrap"
              >
                {parentSaving
                  ? <span className="w-4 h-4 border-2 border-primary-foreground/30 border-t-primary-foreground rounded-full animate-spin" />
                  : <><UserPlus className="w-4 h-4" /> Add</>
                }
              </button>
            </form>

            {parentMsg && (
              <div className={`flex items-center gap-2 text-sm rounded-lg px-3 py-2 border ${parentOk ? 'bg-[#10b981]/10 text-[#10b981] border-[#10b981]/20' : 'bg-red-400/10 text-red-400 border-red-400/20'}`}>
                {parentOk && <CheckCircle className="w-4 h-4 shrink-0" />}
                {parentMsg}
              </div>
            )}
          </div>
        )}
      </main>
    </div>
  );
}

'use client';

import { useState } from 'react';
import { supabase } from '@/lib/supabase';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { useToast } from '@/hooks/use-toast';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { CheckCircle2, Send } from 'lucide-react';

interface Props {
  defaultPlan?: string;
}

export default function DemoRequestForm({ defaultPlan }: Props) {
  const { toast } = useToast();
  const [loading, setLoading] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [form, setForm] = useState({
    full_name: '',
    business_name: '',
    business_type: 'spa',
    email: '',
    phone: '',
    team_size: '1-5',
    message: '',
  });

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!form.full_name || !form.business_name || !form.email) {
      toast({ title: 'Missing information', description: 'Please fill in name, business, and email.', variant: 'destructive' });
      return;
    }
    setLoading(true);
    const { error } = await supabase.from('demo_requests').insert({
      full_name: form.full_name,
      business_name: form.business_name,
      business_type: form.business_type,
      email: form.email,
      phone: form.phone || null,
      team_size: form.team_size,
      message: form.message || null,
      plan_interest: defaultPlan ?? null,
    });
    setLoading(false);
    if (error) {
      toast({ title: 'Something went wrong', description: error.message, variant: 'destructive' });
      return;
    }
    setSubmitted(true);
    toast({ title: 'Request received', description: 'Our team will reach out within 1 business day.' });
  }

  if (submitted) {
    return (
      <div className="bg-card border border-border rounded-2xl p-8 text-center">
        <div className="w-14 h-14 rounded-full bg-green-100 flex items-center justify-center mx-auto mb-4">
          <CheckCircle2 className="w-7 h-7 text-green-600" />
        </div>
        <h3 className="text-xl font-semibold text-foreground mb-2">Thanks {form.full_name.split(' ')[0]}!</h3>
        <p className="text-sm text-muted-foreground max-w-sm mx-auto leading-relaxed">
          We&rsquo;ve received your request for {form.business_name}. A product specialist will be in touch shortly to schedule your personalized walkthrough.
        </p>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="bg-card border border-border rounded-2xl p-6 sm:p-8 space-y-4">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div className="space-y-1.5">
          <Label htmlFor="full_name">Full Name *</Label>
          <Input
            id="full_name"
            value={form.full_name}
            onChange={(e) => setForm({ ...form, full_name: e.target.value })}
            placeholder="Jane Doe"
            required
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="business_name">Business Name *</Label>
          <Input
            id="business_name"
            value={form.business_name}
            onChange={(e) => setForm({ ...form, business_name: e.target.value })}
            placeholder="Bloom Wellness Center"
            required
          />
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div className="space-y-1.5">
          <Label htmlFor="email">Work Email *</Label>
          <Input
            id="email"
            type="email"
            value={form.email}
            onChange={(e) => setForm({ ...form, email: e.target.value })}
            placeholder="jane@bloomwellness.com"
            required
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="phone">Phone</Label>
          <Input
            id="phone"
            value={form.phone}
            onChange={(e) => setForm({ ...form, phone: e.target.value })}
            placeholder="+1 (555) 000-0000"
          />
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div className="space-y-1.5">
          <Label>Business Type</Label>
          <Select value={form.business_type} onValueChange={(v) => setForm({ ...form, business_type: v })}>
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="spa">Day Spa</SelectItem>
              <SelectItem value="med_spa">Med Spa</SelectItem>
              <SelectItem value="clinic">Clinic</SelectItem>
              <SelectItem value="wellness_center">Wellness Center</SelectItem>
              <SelectItem value="salon">Salon</SelectItem>
              <SelectItem value="massage_studio">Massage Studio</SelectItem>
              <SelectItem value="other">Other</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1.5">
          <Label>Team Size</Label>
          <Select value={form.team_size} onValueChange={(v) => setForm({ ...form, team_size: v })}>
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="1-5">1&ndash;5 people</SelectItem>
              <SelectItem value="6-15">6&ndash;15 people</SelectItem>
              <SelectItem value="16-50">16&ndash;50 people</SelectItem>
              <SelectItem value="50+">50+ people</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="message">Tell us what you&rsquo;re looking for (optional)</Label>
        <Textarea
          id="message"
          value={form.message}
          onChange={(e) => setForm({ ...form, message: e.target.value })}
          placeholder="We currently use paper appointment books and want to modernize..."
          rows={3}
        />
      </div>

      <Button
        type="submit"
        disabled={loading}
        className="w-full h-11 bg-accent text-accent-foreground hover:bg-accent/90 font-medium"
      >
        {loading ? 'Sending...' : (
          <>
            <Send className="w-4 h-4 mr-2" />
            Request Your Free Demo
          </>
        )}
      </Button>
      <p className="text-[11px] text-muted-foreground text-center leading-relaxed">
        No credit card required. We&rsquo;ll respond within one business day.
      </p>
    </form>
  );
}

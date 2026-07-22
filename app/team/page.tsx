import Image from 'next/image';
import { supabase } from '@/lib/supabase';
import Navbar from '@/components/navbar';
import Footer from '@/components/footer';

interface StaffMember {
  id: string;
  name: string;
  bio: string | null;
  specialties: string[];
  image_url: string | null;
}

async function getTeam(): Promise<StaffMember[]> {
  const { data } = await supabase
    .from('staff')
    .select('id, name, bio, specialties, image_url')
    .eq('is_active', true)
    .order('name');
  return data ?? [];
}

export default async function TeamPage() {
  const team = await getTeam();

  return (
    <div className="min-h-screen">
      <Navbar />

      {/* Header */}
      <div className="relative bg-primary pt-32 pb-16">
        <div className="absolute inset-0 opacity-20">
          <Image
            src="https://images.unsplash.com/photo-1607008829749-c0f284a49fc4?w=1200&q=60"
            alt=""
            fill
            className="object-cover"
          />
        </div>
        <div className="relative max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 text-center">
          <p className="text-xs font-semibold uppercase tracking-widest text-accent mb-3">Our People</p>
          <h1 className="text-3xl sm:text-5xl font-light text-white mb-4">
            Meet Your <span className="font-semibold italic">Therapists</span>
          </h1>
          <p className="text-white/70 text-sm max-w-lg mx-auto leading-relaxed">
            Our certified therapists bring expertise, warmth, and dedication to every treatment. Each one is trained to tailor your experience to your personal needs.
          </p>
        </div>
      </div>

      {/* Team Grid */}
      <section className="py-16 bg-background">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
          {team.length === 0 ? (
            <div className="text-center py-20 text-muted-foreground text-sm">
              Team profiles coming soon.
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-8">
              {team.map((member) => (
                <div key={member.id} className="group text-center">
                  <div className="relative w-40 h-40 mx-auto mb-5 rounded-full overflow-hidden bg-accent/10 border-4 border-border group-hover:border-accent/30 transition-all duration-300">
                    {member.image_url ? (
                      <Image
                        src={member.image_url}
                        alt={member.name}
                        fill
                        className="object-cover group-hover:scale-105 transition-transform duration-500"
                      />
                    ) : (
                      <div className="absolute inset-0 flex items-center justify-center text-5xl font-light text-accent/40">
                        {member.name[0].toUpperCase()}
                      </div>
                    )}
                  </div>
                  <h3 className="text-lg font-semibold text-foreground mb-1">{member.name}</h3>
                  {member.specialties.length > 0 && (
                    <div className="flex flex-wrap justify-center gap-1.5 mb-3">
                      {member.specialties.map((s) => (
                        <span key={s} className="text-xs bg-accent/10 text-accent px-2.5 py-0.5 rounded-full font-medium">
                          {s}
                        </span>
                      ))}
                    </div>
                  )}
                  {member.bio && (
                    <p className="text-sm text-muted-foreground leading-relaxed max-w-xs mx-auto">
                      {member.bio}
                    </p>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </section>

      <Footer />
    </div>
  );
}

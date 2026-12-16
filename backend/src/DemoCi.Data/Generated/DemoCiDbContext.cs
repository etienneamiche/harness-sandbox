using System;
using System.Collections.Generic;
using Microsoft.EntityFrameworkCore;

namespace DemoCi.Data.Generated;

public partial class DemoCiDbContext : DbContext
{
    public DemoCiDbContext(DbContextOptions<DemoCiDbContext> options)
        : base(options)
    {
    }

    public virtual DbSet<ContactMessage> ContactMessages { get; set; }

    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        modelBuilder.Entity<ContactMessage>(entity =>
        {
            entity.HasKey(e => e.Id).HasName("contact_message_pkey");

            entity.ToTable("contact_message");

            entity.Property(e => e.Id)
                .ValueGeneratedNever()
                .HasColumnName("id");
            entity.Property(e => e.Email).HasColumnName("email");
            entity.Property(e => e.Message).HasColumnName("message");
            entity.Property(e => e.Name).HasColumnName("name");
            entity.Property(e => e.ReceivedAt).HasColumnName("received_at");
            entity.Property(e => e.Subject).HasColumnName("subject");
        });

        OnModelCreatingPartial(modelBuilder);
    }

    partial void OnModelCreatingPartial(ModelBuilder modelBuilder);
}

using System;
using System.Collections.Generic;

namespace DemoCi.Data.Generated;

public partial class ContactMessage
{
    public Guid Id { get; set; }

    public string Name { get; set; } = null!;

    public string Email { get; set; } = null!;

    public string Subject { get; set; } = null!;

    public string Message { get; set; } = null!;

    public DateTime ReceivedAt { get; set; }
}

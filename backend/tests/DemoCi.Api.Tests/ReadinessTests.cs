using System.Collections.Concurrent;
using System.Diagnostics;
using System.Net;
using System.Net.Sockets;
using Shouldly;

namespace DemoCi.Api.Tests;

/// <summary>/ready checks the database; /healthz never does, so an outage takes the app out of traffic without restarting it.</summary>
public sealed class ReadinessTests(ApiFactory factory) : IClassFixture<ApiFactory>
{
    // Nothing listens on this port: the connection is refused at once.
    private const string Unreachable = "Host=127.0.0.1;Port=1;Username=postgres;Database=demo_ci_test";

    [Fact]
    public async Task Ready_WhenTheDatabaseAnswers_Returns200WithoutCache()
    {
        var response = await factory.CreateClient().GetAsync("/ready", TestContext.Current.CancellationToken);

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        response.Headers.CacheControl?.NoStore.ShouldBe(true);
    }

    [Fact]
    public async Task Ready_WhenTheDatabaseIsUnreachable_Returns503AndHealthzStays200()
    {
        using var down = factory.WithWebHostBuilder(builder => builder.UseSetting("ConnectionStrings:Default", Unreachable));
        var client = down.CreateClient();

        var ready = await client.GetAsync("/ready", TestContext.Current.CancellationToken);
        var healthz = await client.GetAsync("/healthz", TestContext.Current.CancellationToken);

        ready.StatusCode.ShouldBe(HttpStatusCode.ServiceUnavailable);
        ready.Headers.CacheControl?.NoStore.ShouldBe(true);
        (await ready.Content.ReadAsStringAsync(TestContext.Current.CancellationToken)).ShouldBe("Unhealthy");
        healthz.StatusCode.ShouldBe(HttpStatusCode.OK);
    }

    [Fact]
    public async Task Ready_WhenTheDatabaseGoesDownAfterASuccess_Returns503()
    {
        // The API reaches the test database through a relay, then the relay goes away with its connections.
        using var relay = new TcpRelay(new IPEndPoint(IPAddress.Loopback, 5292));
        using var app = factory.WithWebHostBuilder(builder =>
            builder.UseSetting("ConnectionStrings:Default", $"Host=127.0.0.1;Port={relay.Port};Username=postgres;Database=demo_ci_test"));
        var client = app.CreateClient();

        var before = await client.GetAsync("/ready", TestContext.Current.CancellationToken);
        relay.Stop();
        var after = await client.GetAsync("/ready", TestContext.Current.CancellationToken);

        before.StatusCode.ShouldBe(HttpStatusCode.OK);
        after.StatusCode.ShouldBe(HttpStatusCode.ServiceUnavailable);
    }

    [Fact]
    public async Task Ready_WhenTheDatabaseHangs_Returns503WithinTheDelay()
    {
        // Accepts the connection and never answers: only the delay of the check ends the wait,
        // well before the connection timeout of Npgsql (15 s).
        using var listener = new TcpListener(IPAddress.Loopback, 0);
        listener.Start();
        var port = ((IPEndPoint)listener.LocalEndpoint).Port;
        using var stuck = factory.WithWebHostBuilder(builder =>
            builder.UseSetting("ConnectionStrings:Default", $"Host=127.0.0.1;Port={port};Username=postgres;Database=demo_ci_test"));
        var client = stuck.CreateClient();

        var watch = Stopwatch.StartNew();
        var ready = await client.GetAsync("/ready", TestContext.Current.CancellationToken);
        watch.Stop();

        ready.StatusCode.ShouldBe(HttpStatusCode.ServiceUnavailable);
        watch.Elapsed.ShouldBeLessThan(TimeSpan.FromSeconds(10));
    }

    [Fact]
    public void Start_WithoutAConnectionString_Fails()
    {
        using var missing = factory.WithWebHostBuilder(builder => builder.UseSetting("ConnectionStrings:Default", string.Empty));

        Should.Throw<InvalidOperationException>(() => missing.CreateClient()).Message.ShouldContain("ConnectionStrings:Default");
    }

    /// <summary>Forwards TCP connections to a target until stopped, then closes all of them.</summary>
    private sealed class TcpRelay : IDisposable
    {
        private readonly TcpListener _listener = new(IPAddress.Loopback, 0);
        private readonly IPEndPoint _target;
        private readonly CancellationTokenSource _stop = new();
        private readonly ConcurrentBag<TcpClient> _connections = [];

        public TcpRelay(IPEndPoint target)
        {
            _target = target;
            _listener.Start();
            Port = ((IPEndPoint)_listener.LocalEndpoint).Port;
            _ = AcceptAsync();
        }

        public int Port { get; }

        public void Stop()
        {
            _stop.Cancel();
            _listener.Stop();
            foreach (var connection in _connections)
            {
                connection.Dispose();
            }
        }

        public void Dispose()
        {
            Stop();
            _listener.Dispose();
            _stop.Dispose();
        }

        private async Task AcceptAsync()
        {
            while (!_stop.IsCancellationRequested)
            {
                TcpClient inbound;
                try
                {
                    inbound = await _listener.AcceptTcpClientAsync(_stop.Token);
                }
                catch (Exception exception) when (_stop.IsCancellationRequested
                    && exception is OperationCanceledException or SocketException or ObjectDisposedException)
                {
                    return;
                }

                _connections.Add(inbound);
                var outbound = new TcpClient();
                _connections.Add(outbound);
                try
                {
                    await outbound.ConnectAsync(_target, _stop.Token);
                }
                catch (Exception exception) when (exception is OperationCanceledException or SocketException or ObjectDisposedException)
                {
                    // The database is out of reach (or the relay stops): close this connection at once, so the
                    // check fails on it instead of waiting for its delay, and keep relaying the next ones.
                    inbound.Dispose();
                    continue;
                }

                _ = PipeAsync(inbound, outbound);
                _ = PipeAsync(outbound, inbound);
            }
        }

        private async Task PipeAsync(TcpClient from, TcpClient to)
        {
            try
            {
                await from.GetStream().CopyToAsync(to.GetStream(), _stop.Token);
            }
            catch (Exception exception) when (exception is OperationCanceledException or IOException or SocketException or ObjectDisposedException)
            {
                // Stopped, or one side closed.
            }
        }
    }
}

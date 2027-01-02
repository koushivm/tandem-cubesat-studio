function test_tandem(url)
% Run against a fresh connected session in a temporary output directory.
    client = TandemClient(url);
    client.select('Kestrel', 'Chennai');
    r = client.analyze();
    assert(abs(r.pair.covered_s - 450.023) < .001);
    assert(numel(r.samples) == 721);
    client.addSatellite('Research', struct('inclination_deg', 80));
    client.addSite('Delta', 10.9, 79.8, 'Target', 12);
    client.select('Research', 'Delta');
    r = client.analyze();
    delay = [r.samples.range_km] ./ 299.792458;
    client.channel('One way delay', 'ms', delay);
    revision = client.publish();
    reader = TandemClient(url);
    assert(reader.Revision == revision && reader.Satellite == 4 && reader.Site == 5);
    assert(max(abs(reader.Series.values(:) - delay(:))) < 1e-8);
    reader.Scenario.satellites = reader.Scenario.satellites(1);
    reader.Scenario.sites = reader.Scenario.sites(1);
    reader.select('Kestrel', 'Chennai');
    oneObject = reader.analyze();
    assert(numel(oneObject.samples) == 721);
    file = [tempname '.json'];
    reader.saveScenario(file);
    cleanup = onCleanup(@() delete(file));
    client.openScenario(file);
    assert(numel(client.Scenario.satellites) == 1);
    cmd = struct('at', 710, 'action', 'restore', 'id', 1);
    r = client.mission('Jammed collar', struct('seed', 42), cmd, struct('hours', 2));
    assert(r.verification.pass && r.flight.summary.duration == 715);
    assert(r.fleet.summary.duration == 7200);
    target = struct('name','Delta','lat',11,'lon',80,'priority',1);
    request = struct('disabled',0,'targets',target,'hours',1);
    one = client.mission('Stereo survey', struct('seed',42), [], request);
    assert(one.fleet.summary.requests == 1);
    request.disabled = {0};
    request.targets = {target};
    two = client.mission('Stereo survey', struct('seed',42), [], request);
    assert(two.fleet.summary.requests == 1);
    % Use a normal Python-client save with varying property order between sites.
    fixture = fullfile(getenv('RUNNER_TEMP'), 'python-exchange.json');
    if isfile(fixture)
        client.openScenario(fixture);
        client.select('PythonSat', 'PythonSite');
        exchanged = client.analyze();
        assert(exchanged.pair.satellite == 3 && exchanged.pair.site == 4);
    end
    disp('MATLAB scenario, curve, singleton exchange and docking verified')
end

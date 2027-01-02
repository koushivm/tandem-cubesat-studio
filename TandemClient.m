classdef TandemClient < handle
    % Connect to the same scenario that is displayed in the Tandem browser.
    properties
        Scenario
        Satellite = 1
        Site = 1
        Series = []
    end
    properties (SetAccess = private)
        Revision
    end
    properties (Access = private)
        Base
        Key
    end
    methods
        function obj = TandemClient(url)
            parts = regexp(strtrim(char(url)), ...
                '^(http://127\.0\.0\.1:[0-9]{1,5})/#tandem=([a-f0-9]{48})$', 'tokens', 'once');
            assert(~isempty(parts), 'Use the private URL printed by node connect.js');
            obj.Base = parts{1};
            obj.Key = parts{2};
            obj.pull();
        end
        function pull(obj)
            data = webread([obj.Base '/state'], obj.options());
            obj.assignDocument(data.document);
            obj.Revision = data.revision;
        end
        function select(obj, satellite, site)
            i = find(strcmp({obj.Scenario.satellites.name}, satellite), 1);
            j = find(strcmp({obj.Scenario.sites.name}, site), 1);
            assert(~isempty(i) && ~isempty(j), 'Unknown object name');
            obj.Satellite = i;
            obj.Site = j;
            obj.Series = [];
        end
        function addSatellite(obj, name, elements)
            sat = obj.Scenario.satellites(1);
            sat.name = char(name);
            keys = fieldnames(elements);
            for i = 1:numel(keys)
                key = keys{i};
                assert(isfield(sat, key) && ~strcmp(key, 'name'), 'Unknown orbital property');
                sat.(key) = elements.(key);
            end
            obj.Scenario.satellites(end+1) = sat;
            obj.Series = [];
        end
        function addSite(obj, name, latitude, longitude, kind, mask)
            site = obj.Scenario.sites(1);
            site.name = char(name);
            site.lat_deg = latitude;
            site.lon_deg = longitude;
            site.kind = char(kind);
            site.mask_deg = mask;
            obj.Scenario.sites(end+1) = site;
            obj.Series = [];
        end
        function result = analyze(obj)
            % A private calculation leaves the displayed revision unchanged.
            result = webwrite([obj.Base '/analyze'], obj.document(false), obj.options());
        end
        function output = mission(obj, preset, parameters, commands, fleet)
            body = struct('preset', char(preset));
            if nargin >= 3
                body.parameters = parameters;
            end
            if nargin >= 4
                body.commands = obj.asList(commands);
            end
            if nargin >= 5
                if isfield(fleet, 'disabled')
                    fleet.disabled = obj.asList(fleet.disabled);
                end
                if isfield(fleet, 'targets')
                    fleet.targets = obj.asList(fleet.targets);
                end
                body.fleet = fleet;
            end
            output = webwrite([obj.Base '/mission'], body, obj.options());
        end
        function channel(obj, name, unit, values)
            assert(isnumeric(values) && isreal(values) && isvector(values) && all(isfinite(values)), ...
                'Provide a finite numeric vector');
            obj.Series = struct('name', char(name), 'unit', char(unit), 'values', values(:)');
        end
        function revision = publish(obj)
            body = struct('revision', obj.Revision, 'document', obj.document(true));
            reply = webwrite([obj.Base '/publish'], body, obj.options());
            obj.Revision = reply.revision;
            revision = obj.Revision;
        end
        function saveScenario(obj, filename)
            doc = obj.document(true);
            webwrite([obj.Base '/analyze'], doc, obj.options());
            assert(~isfile(filename), 'Choose a new filename');
            fid = fopen(filename, 'wt', 'n', 'UTF-8');
            assert(fid >= 0, 'Cannot open output file');
            cleanup = onCleanup(@() fclose(fid));
            fprintf(fid, '%s\n', jsonencode(doc));
        end
        function openScenario(obj, filename)
            doc = jsondecode(fileread(filename));
            assert(strcmp(doc.type, 'Tandem scenario'), 'Expected a Tandem scenario');
            obj.assignDocument(doc);
        end
    end
    methods (Access = private)
        function opts = options(obj)
            opts = weboptions('Timeout', 90, 'ContentType', 'json', 'MediaType', ...
                'application/json', 'HeaderFields', {'X-Tandem', obj.Key});
        end
        function values = asList(~, values)
            if ~iscell(values)
                values = num2cell(values);
            end
            values = reshape(values, 1, []);
        end
        function items = objects(~, items)
            % Different field ordering can make jsondecode return a cell array.
            if iscell(items)
                ordered = cellfun(@orderfields, items, 'UniformOutput', false);
                items = [ordered{:}];
            end
            assert(isstruct(items) && ~isempty(items), 'Expected a nonempty list of objects');
            items = reshape(items, 1, []);
        end
        function assignDocument(obj, d)
            s = d.scenario;
            s.satellites = obj.objects(s.satellites);
            s.sites = obj.objects(s.sites);
            obj.Scenario = s;
            obj.Satellite = d.satellite + 1;
            obj.Site = d.site + 1;
            obj.Series = [];
            if isfield(d, 'channel')
                obj.Series = d.channel;
            end
        end
        function doc = document(obj, withChannel)
            s = obj.Scenario;
            % JSON requires arrays even when there is only one spacecraft or site.
            s.satellites = num2cell(reshape(s.satellites, 1, []));
            s.sites = num2cell(reshape(s.sites, 1, []));
            doc = struct('type','Tandem scenario','scenario',s, ...
                'satellite',obj.Satellite-1,'site',obj.Site-1);
            if withChannel && ~isempty(obj.Series)
                doc.channel = obj.Series;
            end
        end
    end
end
